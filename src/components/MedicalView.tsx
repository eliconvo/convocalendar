import React, { useEffect, useMemo, useState } from 'react';
import {
  FileText,
  KeyRound,
  Lock,
  Pencil,
  Pill,
  Plus,
  Search,
  ShieldCheck,
  Stethoscope,
  Syringe,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import {
  FamilyPerson,
  MedicalMemberGroup,
  MedicalRecord,
  MedicalRecordType,
  MedicalSensitiveDetails,
} from '../types/family';
import { decryptMedicalPayload, encryptMedicalPayload, isCiphertextPayload } from '../utils/crypto';
import { addDateCadence, getTodayDateKey, validateMedicalInput } from '../utils/familyLogic';

interface MedicalViewProps {
  records: MedicalRecord[];
  members: FamilyPerson[];
  onAddRecord: (record: Omit<MedicalRecord, 'id' | 'authorId'>) => void;
  onEditRecord?: (record: MedicalRecord) => void;
  onDeleteRecord?: (recordId: string) => void;
  onReplaceRecords: (records: MedicalRecord[]) => void;
  onUpdateRecordStatus: (recordId: string) => void;
  defaultEncryptOnSave?: boolean;
}

const TYPE_LABELS: Record<MedicalRecordType, string> = {
  checkup: 'Checkup',
  vaccination: 'Vaccination',
  lab: 'Lab Result',
  prescription: 'Prescription',
};

export const MedicalView: React.FC<MedicalViewProps> = ({
  records,
  members,
  onAddRecord,
  onEditRecord,
  onDeleteRecord,
  onReplaceRecords,
  onUpdateRecordStatus,
  defaultEncryptOnSave = true,
}) => {
  const todayKey = getTodayDateKey();
  const [selectedMember, setSelectedMember] = useState<string>('all');
  const [selectedType, setSelectedType] = useState<'all' | MedicalRecordType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [vaultPassphrase, setVaultPassphrase] = useState<string>('');
  const [vaultUnlocked, setVaultUnlocked] = useState<boolean>(false);
  const [decryptedMap, setDecryptedMap] = useState<Record<string, MedicalSensitiveDetails>>({});
  const [vaultError, setVaultError] = useState<string | null>(null);
  const [vaultNotice, setVaultNotice] = useState<string | null>(null);

  const [showAddModal, setShowAddModal] = useState(false);
  const [editingRecord, setEditingRecord] = useState<MedicalRecord | null>(null);
  const [memberName, setMemberName] = useState(
    () => members.find((m) => m.role === 'Child')?.name || members[0]?.name || 'Leo',
  );
  const [recordType, setRecordType] = useState<MedicalRecordType>('vaccination');
  const [title, setTitle] = useState('');
  const [provider, setProvider] = useState('Dr. Hannah Chen · Bay Pediatrics');
  const [recordDate, setRecordDate] = useState(todayKey);
  const [followUpDate, setFollowUpDate] = useState(() => addDateCadence(todayKey, 'quarterly', 2));
  const [dosageOrLot, setDosageOrLot] = useState('');
  const [findings, setFindings] = useState('');
  const [notes, setNotes] = useState('');
  const [encryptOnSave, setEncryptOnSave] = useState(defaultEncryptOnSave);
  const [formError, setFormError] = useState<string | null>(null);

  const resolvedMemberName = members.some((m) => m.name === memberName)
    ? memberName
    : members[0]?.name || '';

  useEffect(() => {
    if (selectedMember !== 'all' && !members.some((m) => m.name === selectedMember)) {
      setSelectedMember('all');
    }
  }, [members, selectedMember]);

  useEffect(() => {
    setEncryptOnSave(defaultEncryptOnSave);
  }, [defaultEncryptOnSave]);

  useEffect(() => {
    if (!showAddModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowAddModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showAddModal]);

  const encryptedCount = useMemo(
    () => records.filter((r) => r.isEncrypted || isCiphertextPayload(r.encryptedPayload)).length,
    [records],
  );

  const unencryptedCount = records.length - encryptedCount;

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((r) => {
      if (selectedMember !== 'all' && r.memberName !== selectedMember) return false;
      if (selectedType !== 'all' && r.recordType !== selectedType) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.provider.toLowerCase().includes(q) ||
        r.memberName.toLowerCase().includes(q) ||
        TYPE_LABELS[r.recordType].toLowerCase().includes(q)
      );
    });
  }, [records, selectedMember, selectedType, searchQuery]);

  const handleUnlockVault = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vaultPassphrase.trim()) {
      setVaultError('Enter a vault passphrase to unlock encrypted medical records.');
      return;
    }
    setVaultError(null);
    setVaultNotice(null);
    const nextDecrypted: Record<string, MedicalSensitiveDetails> = {};
    try {
      for (const rec of records) {
        if (rec.isEncrypted || isCiphertextPayload(rec.encryptedPayload)) {
          nextDecrypted[rec.id] = await decryptMedicalPayload(
            rec.encryptedPayload,
            vaultPassphrase,
          );
        }
      }
      setDecryptedMap(nextDecrypted);
      setVaultUnlocked(true);
    } catch {
      setVaultError('Passphrase did not match existing encrypted records.');
      setVaultUnlocked(false);
    }
  };

  const handleEncryptAllRecords = async () => {
    const pass = vaultPassphrase.trim();
    if (pass.length < 4) {
      setVaultError('Enter a passphrase with at least 4 characters before encrypting records.');
      return;
    }
    if (encryptedCount > 0 && !vaultUnlocked) {
      setVaultError('Unlock the existing encrypted vault first so all records share the same passphrase.');
      return;
    }
    setVaultError(null);
    const nextDecrypted: Record<string, MedicalSensitiveDetails> = { ...decryptedMap };
    const updated: MedicalRecord[] = [];
    for (const rec of records) {
      if (rec.isEncrypted || isCiphertextPayload(rec.encryptedPayload)) {
        updated.push(rec);
        continue;
      }
      let details: MedicalSensitiveDetails = rec.decryptedDetails ?? {
        notes: '',
        dosageOrLot: '',
        findings: '',
      };
      if (!rec.decryptedDetails) {
        try {
          details = JSON.parse(rec.encryptedPayload) as MedicalSensitiveDetails;
        } catch {
          // Keep empty fallback
        }
      }
      const cipher = await encryptMedicalPayload(details, pass);
      nextDecrypted[rec.id] = details;
      updated.push({
        ...rec,
        encryptedPayload: cipher,
        isEncrypted: true,
        decryptedDetails: details,
      });
    }
    setDecryptedMap(nextDecrypted);
    setVaultUnlocked(true);
    setVaultNotice('All health records are now encrypted with AES-256-GCM.');
    onReplaceRecords(updated);
  };

  const handleLockVault = () => {
    setVaultUnlocked(false);
    setDecryptedMap({});
    setVaultNotice(null);
  };

  const openAddRecordModal = () => {
    setEditingRecord(null);
    setTitle('');
    setProvider('Dr. Hannah Chen · Bay Pediatrics');
    setRecordDate(todayKey);
    setFollowUpDate(addDateCadence(todayKey, 'quarterly', 2));
    setDosageOrLot('');
    setFindings('');
    setNotes('');
    setEncryptOnSave(defaultEncryptOnSave);
    setFormError(null);
    setShowAddModal(true);
  };

  const openEditRecordModal = (rec: MedicalRecord, resolved: MedicalSensitiveDetails | null) => {
    setEditingRecord(rec);
    setMemberName(rec.memberName);
    setRecordType(rec.recordType);
    setTitle(rec.title);
    setProvider(rec.provider);
    setRecordDate(rec.recordDate);
    setFollowUpDate(rec.followUpDate);
    setDosageOrLot(resolved?.dosageOrLot ?? '');
    setFindings(resolved?.findings ?? '');
    setNotes(resolved?.notes ?? '');
    setEncryptOnSave(rec.isEncrypted || isCiphertextPayload(rec.encryptedPayload));
    setFormError(null);
    setShowAddModal(true);
  };

  const handleSubmitRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateMedicalInput({ memberName: resolvedMemberName, title, recordDate });
    if (err) {
      setFormError(err);
      return;
    }

    const details: MedicalSensitiveDetails = {
      notes: notes.trim(),
      dosageOrLot: dosageOrLot.trim(),
      findings: findings.trim(),
    };

    const chosenMember = members.find((m) => m.name === resolvedMemberName);
    const memberGroup: MedicalMemberGroup =
      chosenMember?.role === 'Child' ? 'child' : 'parent';

    let encryptedPayload = JSON.stringify(details);
    let isEncrypted = false;

    if (encryptOnSave) {
      const pass = vaultPassphrase.trim();
      if (pass.length < 4) {
        setFormError(
          'Set a vault passphrase (4+ chars) in the security bar or disable encryption for this entry.',
        );
        return;
      }
      if (encryptedCount > 0 && !vaultUnlocked && !editingRecord) {
        setFormError('Unlock the vault first so new encrypted records match your family passphrase.');
        return;
      }
      encryptedPayload = await encryptMedicalPayload(details, pass);
      isEncrypted = true;
    }

    if (editingRecord && onEditRecord) {
      const updatedRec: MedicalRecord = {
        ...editingRecord,
        memberName: resolvedMemberName,
        memberGroup,
        recordType,
        title: title.trim(),
        provider: provider.trim(),
        recordDate,
        followUpDate,
        encryptedPayload,
        isEncrypted,
        decryptedDetails: details,
      };
      onEditRecord(updatedRec);
      if (isEncrypted) {
        setDecryptedMap((prev) => ({ ...prev, [updatedRec.id]: details }));
      }
    } else {
      onAddRecord({
        memberName: resolvedMemberName,
        memberGroup,
        recordType,
        title: title.trim(),
        provider: provider.trim(),
        recordDate,
        followUpDate,
        encryptedPayload,
        isEncrypted,
        status:
          followUpDate >= todayKey && recordDate >= todayKey ? 'scheduled' : 'completed',
        decryptedDetails: details,
      });
    }

    setTitle('');
    setDosageOrLot('');
    setFindings('');
    setNotes('');
    setEditingRecord(null);
    setFormError(null);
    setShowAddModal(false);
    if (isEncrypted) {
      setVaultUnlocked(true);
    }
  };

  const renderTypeIcon = (t: MedicalRecordType) => {
    switch (t) {
      case 'vaccination':
        return <Syringe className="w-4 h-4 text-teal-700 dark:text-teal-400" />;
      case 'lab':
        return <FileText className="w-4 h-4 text-teal-700 dark:text-teal-400" />;
      case 'prescription':
        return <Pill className="w-4 h-4 text-teal-700 dark:text-teal-400" />;
      default:
        return <Stethoscope className="w-4 h-4 text-teal-700 dark:text-teal-400" />;
    }
  };

  const resolveDetails = (rec: MedicalRecord): MedicalSensitiveDetails | null => {
    if (!rec.isEncrypted && !isCiphertextPayload(rec.encryptedPayload)) {
      if (rec.decryptedDetails) return rec.decryptedDetails;
      try {
        return JSON.parse(rec.encryptedPayload) as MedicalSensitiveDetails;
      } catch {
        return null;
      }
    }
    if (!vaultUnlocked) return null;
    return decryptedMap[rec.id] ?? rec.decryptedDetails ?? null;
  };

  return (
    <div className="space-y-6">
      {/* Zero-Knowledge AES-GCM Vault Encryption Bar */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Client-Side Encrypted Health Vault (AES-256-GCM)
            </h2>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Clinical notes, prescription dosages, and lab findings are encrypted in your browser before cloud sync.{' '}
            <span className="font-mono-nums">{encryptedCount}</span> encrypted record(s) stored.
          </p>
          {encryptedCount === 0 && !vaultError ? (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Enter any 4+ character family passphrase to lock and encrypt your records locally.
            </p>
          ) : null}
          {vaultError ? (
            <p className="text-xs text-rose-700 dark:text-rose-400">{vaultError}</p>
          ) : null}
          {vaultNotice ? (
            <p className="text-xs text-teal-700 dark:text-teal-400 font-medium">{vaultNotice}</p>
          ) : null}
        </div>

        <form
          onSubmit={handleUnlockVault}
          className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0"
        >
          <div className="relative">
            <KeyRound className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="password"
              aria-label="Vault encryption passphrase"
              value={vaultPassphrase}
              onChange={(e) => setVaultPassphrase(e.target.value)}
              placeholder="Enter family passphrase"
              className="pl-8 pr-3 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 w-48 sm:w-52"
            />
          </div>
          {!vaultUnlocked ? (
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium hover:bg-slate-800 dark:hover:bg-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Unlock className="w-3.5 h-3.5" />
              <span>Unlock Vault</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleLockVault}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
              <span>Lock Vault</span>
            </button>
          )}
          {unencryptedCount > 0 && vaultPassphrase.trim().length >= 4 ? (
            <button
              type="button"
              onClick={handleEncryptAllRecords}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Encrypt All</span>
            </button>
          ) : null}
        </form>
      </section>

      {/* Filters & Add Record Action */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div
              className="flex flex-wrap items-center gap-1"
              role="group"
              aria-label="Filter by family member"
            >
              <button
                type="button"
                onClick={() => setSelectedMember('all')}
                className={`px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-medium cursor-pointer ${
                  selectedMember === 'all'
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                All Members
              </button>
              {members.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedMember(m.name)}
                  className={`px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-medium cursor-pointer ${
                    selectedMember === m.name
                      ? 'bg-teal-700 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {m.name}
                </button>
              ))}
            </div>

            <span className="hidden sm:inline text-slate-300 dark:text-slate-700">|</span>

            <div
              className="flex flex-wrap items-center gap-1"
              role="group"
              aria-label="Filter by medical category"
            >
              {(['all', 'checkup', 'vaccination', 'lab', 'prescription'] as const).map((tp) => (
                <button
                  key={tp}
                  type="button"
                  onClick={() => setSelectedType(tp)}
                  className={`px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-medium cursor-pointer ${
                    selectedType === tp
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {tp === 'all' ? 'All Types' : TYPE_LABELS[tp]}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={openAddRecordModal}
            className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 whitespace-nowrap shrink-0 cursor-pointer self-start lg:self-auto"
          >
            <Plus className="w-4 h-4" />
            <span>Add Health Record</span>
          </button>
        </div>

        <div className="border-t border-slate-100 dark:border-slate-800 pt-3">
          <div className="relative max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              aria-label="Search medical records"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search checkups, clinics, labs, or vaccines..."
              className="w-full pl-8 pr-3 py-1.5 min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>
        </div>
      </div>

      {/* Records List */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {filteredRecords.length === 0 ? (
          <div className="md:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              No health records match your current filters.
            </p>
          </div>
        ) : (
          filteredRecords.map((rec) => {
            const details = resolveDetails(rec);
            const locked =
              (rec.isEncrypted || isCiphertextPayload(rec.encryptedPayload)) && !details;
            return (
              <article
                key={rec.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-lg bg-teal-50 dark:bg-teal-950/60 border border-teal-100 dark:border-teal-900 flex items-center justify-center shrink-0">
                        {renderTypeIcon(rec.recordType)}
                      </div>
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {rec.title}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {rec.memberName} ({rec.memberGroup === 'child' ? 'Child' : 'Parent'}) ·{' '}
                          {TYPE_LABELS[rec.recordType]}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`text-xs font-medium ${
                          rec.status === 'completed'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {rec.status === 'completed' ? 'Completed' : 'Scheduled'}
                      </span>
                      {onEditRecord && !locked ? (
                        <button
                          type="button"
                          onClick={() => openEditRecordModal(rec, details)}
                          aria-label={`Edit record ${rec.title}`}
                          className="min-w-[30px] min-h-[30px] flex items-center justify-center rounded-md text-slate-400 dark:text-slate-500 hover:text-teal-700 dark:hover:text-teal-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      ) : null}
                      {onDeleteRecord ? (
                        <button
                          type="button"
                          onClick={() => onDeleteRecord(rec.id)}
                          aria-label={`Delete record ${rec.title}`}
                          className="min-w-[30px] min-h-[30px] flex items-center justify-center rounded-md text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      ) : null}
                    </div>
                  </div>

                  <div className="text-xs text-slate-600 dark:text-slate-300 flex flex-wrap gap-x-3 gap-y-1">
                    <span>{rec.provider}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Date:{' '}
                      <strong className="font-mono-nums font-medium">{rec.recordDate}</strong>
                    </span>
                    {rec.followUpDate ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          Follow-up:{' '}
                          <strong className="font-mono-nums font-medium text-teal-800 dark:text-teal-300">
                            {rec.followUpDate}
                          </strong>
                        </span>
                      </>
                    ) : null}
                  </div>

                  {locked ? (
                    <div className="border-t border-slate-100 dark:border-slate-800 pt-3 flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-400">
                      <Lock className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                      <span>
                        Protected by AES-256-GCM encryption. Enter your vault passphrase above to view notes and findings.
                      </span>
                    </div>
                  ) : details ? (
                    <div className="border-t border-slate-100 dark:border-slate-800 pt-3 space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                      {details.dosageOrLot ? (
                        <p>
                          <span className="font-medium text-slate-900 dark:text-slate-100">
                            Dosage / Vaccine Lot:
                          </span>{' '}
                          {details.dosageOrLot}
                        </p>
                      ) : null}
                      {details.findings ? (
                        <p>
                          <span className="font-medium text-slate-900 dark:text-slate-100">
                            Results / Clearance:
                          </span>{' '}
                          {details.findings}
                        </p>
                      ) : null}
                      {details.notes ? (
                        <p>
                          <span className="font-medium text-slate-900 dark:text-slate-100">
                            Notes:
                          </span>{' '}
                          {details.notes}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                {rec.status === 'scheduled' ? (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => onUpdateRecordStatus(rec.id)}
                      className="px-3 py-1.5 min-h-[34px] rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Mark Checkup Completed
                    </button>
                  </div>
                ) : null}
              </article>
            );
          })
        )}
      </div>

      {/* Add Medical Record Modal */}
      {showAddModal ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 dark:bg-black/65 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-medical-title"
        >
          <form
            onSubmit={handleSubmitRecord}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3
                id="add-medical-title"
                className="text-lg font-semibold text-slate-900 dark:text-slate-100"
              >
                {editingRecord ? 'Edit Medical Record' : 'Add Medical or Vaccination Record'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowAddModal(false);
                  setEditingRecord(null);
                }}
                aria-label="Close medical record dialog"
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError ? (
              <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 rounded-lg p-2.5">
                {formError}
              </p>
            ) : null}

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="med-member-select"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Family Member
                </label>
                <select
                  id="med-member-select"
                  value={resolvedMemberName}
                  onChange={(e) => setMemberName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-950"
                >
                  {members.map((m) => (
                    <option key={m.id} value={m.name}>
                      {m.name} ({m.role})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="med-type-select"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Record Type
                </label>
                <select
                  id="med-type-select"
                  value={recordType}
                  onChange={(e) => setRecordType(e.target.value as MedicalRecordType)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-950"
                >
                  <option value="checkup">Checkup</option>
                  <option value="vaccination">Child Vaccination</option>
                  <option value="lab">Lab Result</option>
                  <option value="prescription">Prescription</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="med-title-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Record Title
              </label>
              <input
                id="med-title-input"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Pediatric Dental Cleaning or MMR Dose 2"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="med-provider-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Doctor / Clinic
              </label>
              <input
                id="med-provider-input"
                type="text"
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="med-date-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Visit / Record Date
                </label>
                <input
                  id="med-date-input"
                  type="date"
                  value={recordDate}
                  onChange={(e) => setRecordDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-nums text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="med-followup-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Follow-up Reminder Date
                </label>
                <input
                  id="med-followup-input"
                  type="date"
                  value={followUpDate}
                  onChange={(e) => setFollowUpDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-nums text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="med-lot-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Dosage / Vaccine Lot Number
              </label>
              <input
                id="med-lot-input"
                type="text"
                value={dosageOrLot}
                onChange={(e) => setDosageOrLot(e.target.value)}
                placeholder="Optional Rx strength or vaccine lot"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="med-findings-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Lab Results / Clinical Findings
              </label>
              <input
                id="med-findings-input"
                type="text"
                value={findings}
                onChange={(e) => setFindings(e.target.value)}
                placeholder="e.g., Normal CBC panel, cleared for sports"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="med-notes-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Private Notes
              </label>
              <textarea
                id="med-notes-input"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="flex items-center gap-2">
              <input
                id="med-encrypt-check"
                type="checkbox"
                checked={encryptOnSave}
                onChange={(e) => setEncryptOnSave(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 dark:border-slate-700"
              />
              <label
                htmlFor="med-encrypt-check"
                className="text-xs text-slate-700 dark:text-slate-300"
              >
                Encrypt clinical details with vault passphrase before saving
              </label>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="px-4 py-2 min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 min-h-[40px] rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 cursor-pointer"
              >
                {editingRecord ? 'Update Record' : 'Save Record'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
};
