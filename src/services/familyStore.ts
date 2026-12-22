import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Unsubscribe,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  BLUEPRINT_LIMITS,
  FamilyBill,
  FamilyEvent,
  FamilyMessage,
  FamilyPerson,
  FamilyWorkspaceInfo,
  MedicalRecord,
  ScrapbookAlbum,
  ScrapbookItem,
} from '../types/family';
import { db, handleFirestoreError, OperationType } from './firebaseClient';

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, BLUEPRINT_LIMITS.ID_MAX);
  return cleaned || `id-${Date.now()}`;
}

function makeInviteCode(seed?: string): string {
  const randomSuffix = Math.random().toString(36).slice(2, 8).toUpperCase();
  const base = (seed || randomSuffix).replace(/[^a-zA-Z0-9_-]/g, '').toUpperCase().slice(0, 6);
  return `HL${(base + randomSuffix).slice(0, 6)}`;
}

export async function ensureFamilyWorkspace(user: User): Promise<FamilyWorkspaceInfo> {
  const userPath = `users/${user.uid}`;
  try {
    const userSnap = await getDoc(doc(db, 'users', user.uid));
    if (userSnap.exists()) {
      const existingFamilyId = userSnap.data().familyId as string | undefined;
      if (existingFamilyId) {
        const famSnap = await getDoc(doc(db, 'families', existingFamilyId));
        if (famSnap.exists()) {
          const fam = famSnap.data();
          const inviteCode = String(fam.inviteCode ?? '');
          const familyName = String(fam.name ?? 'Family Workspace');
          const ownerId = String(fam.ownerId ?? '');
          const isOwner = ownerId === user.uid;
          if (isOwner && inviteCode.length >= 6) {
            const inviteRef = doc(db, 'familyInvites', inviteCode);
            const inviteSnap = await getDoc(inviteRef);
            if (!inviteSnap.exists()) {
              await setDoc(inviteRef, {
                familyId: existingFamilyId,
                familyName: familyName.slice(0, BLUEPRINT_LIMITS.NAME_MAX),
                ownerId: user.uid,
                createdAt: serverTimestamp(),
              });
            }
          }
          return {
            familyId: existingFamilyId,
            name: familyName,
            ownerId,
            inviteCode,
            isOwner,
          };
        }
      }
    }

    const familyId = sanitizeId(`fam-${user.uid.slice(0, 16)}`);
    const displayName = (user.displayName || user.email?.split('@')[0] || 'Parent').slice(
      0,
      BLUEPRINT_LIMITS.NAME_MAX,
    );
    const familyName = `${displayName.split(' ')[0]}'s Family`.slice(0, BLUEPRINT_LIMITS.NAME_MAX);
    const inviteCode = makeInviteCode(user.uid.slice(0, 6));

    const batch = writeBatch(db);
    batch.set(doc(db, 'families', familyId), {
      name: familyName,
      ownerId: user.uid,
      inviteCode,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'families', familyId, 'members', user.uid), {
      uid: user.uid,
      displayName,
      role: 'owner',
      joinedAt: serverTimestamp(),
      inviteCode,
    });
    batch.set(doc(db, 'familyInvites', inviteCode), {
      familyId,
      familyName,
      ownerId: user.uid,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', user.uid), {
      uid: user.uid,
      displayName,
      familyId,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', user.uid, 'private', 'info'), {
      email: (user.email || 'family@convocalendar.app').slice(0, 180),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return {
      familyId,
      name: familyName,
      ownerId: user.uid,
      inviteCode,
      isOwner: true,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function joinFamilyByInviteCode(
  user: User,
  rawCode: string,
): Promise<FamilyWorkspaceInfo> {
  const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (code.length < 6 || code.length > 24) {
    throw new Error('Invite codes must be 6–24 letters or numbers.');
  }
  const invitePath = `familyInvites/${code}`;
  try {
    const inviteSnap = await getDoc(doc(db, 'familyInvites', code));
    if (!inviteSnap.exists()) {
      throw new Error('No family workspace matches that invite code.');
    }
    const invite = inviteSnap.data();
    const targetFamilyId = String(invite.familyId ?? '');
    const familyName = String(invite.familyName ?? 'Family Workspace');
    const ownerId = String(invite.ownerId ?? '');
    if (!targetFamilyId) {
      throw new Error('Invite record is missing a target family workspace.');
    }

    const displayName = (user.displayName || user.email?.split('@')[0] || 'Member').slice(
      0,
      BLUEPRINT_LIMITS.NAME_MAX,
    );

    const existingMemberSnap = await getDoc(
      doc(db, 'families', targetFamilyId, 'members', user.uid),
    );
    const batch = writeBatch(db);
    if (!existingMemberSnap.exists()) {
      batch.set(doc(db, 'families', targetFamilyId, 'members', user.uid), {
        uid: user.uid,
        displayName,
        role: 'member',
        joinedAt: serverTimestamp(),
        inviteCode: code,
      });
    }
    batch.update(doc(db, 'users', user.uid), {
      displayName,
      familyId: targetFamilyId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    return {
      familyId: targetFamilyId,
      name: familyName,
      ownerId,
      inviteCode: code,
      isOwner: ownerId === user.uid,
    };
  } catch (error) {
    if (error instanceof Error && !error.message.includes('Firebase')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, invitePath);
  }
}

export async function regenerateFamilyInviteCode(
  workspace: FamilyWorkspaceInfo,
  user: User,
): Promise<FamilyWorkspaceInfo> {
  if (!workspace.isOwner) {
    throw new Error('Only the family owner can regenerate the invite code.');
  }
  const newCode = makeInviteCode();
  const famPath = `families/${workspace.familyId}`;
  try {
    // Update the family doc first so get(/families/...).data.inviteCode matches on invite creation
    await updateDoc(doc(db, 'families', workspace.familyId), {
      inviteCode: newCode,
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'familyInvites', newCode), {
      familyId: workspace.familyId,
      familyName: workspace.name.slice(0, BLUEPRINT_LIMITS.NAME_MAX),
      ownerId: user.uid,
      createdAt: serverTimestamp(),
    });
    if (workspace.inviteCode && workspace.inviteCode !== newCode) {
      await deleteDoc(doc(db, 'familyInvites', workspace.inviteCode)).catch(() => {});
    }
    return {
      ...workspace,
      inviteCode: newCode,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, famPath);
  }
}

export function subscribeFamilyProfiles(
  familyId: string,
  onData: (profiles: FamilyPerson[]) => void,
): Unsubscribe {
  const path = `families/${familyId}/profiles`;
  const q = query(collection(db, 'families', familyId, 'profiles'), orderBy('createdAt', 'asc'), limit(20));
  return onSnapshot(
    q,
    (snap) => {
      const items: FamilyPerson[] = snap.docs.map((d) => {
        const data = d.data();
        const year = Number(data.birthYear ?? 0);
        return {
          id: d.id,
          name: String(data.name ?? ''),
          role: (data.role as FamilyPerson['role']) ?? 'Member',
          colorHex: String(data.colorHex ?? '#0F766E'),
          birthYear: year >= 1900 && year <= 2035 ? year : undefined,
          authorId: String(data.authorId ?? ''),
        };
      });
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path),
  );
}

export async function saveFamilyProfile(
  familyId: string,
  uid: string,
  person: FamilyPerson,
) {
  const docId = sanitizeId(person.id);
  const path = `families/${familyId}/profiles/${docId}`;
  try {
    await setDoc(doc(db, 'families', familyId, 'profiles', docId), {
      name: person.name.trim().slice(0, BLUEPRINT_LIMITS.NAME_MAX),
      role: person.role,
      colorHex: /^#[0-9a-fA-F]{6}$/.test(person.colorHex) ? person.colorHex : '#0F766E',
      birthYear: person.birthYear && person.birthYear >= 1900 && person.birthYear <= 2035
        ? Math.floor(person.birthYear)
        : 0,
      authorId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateFamilyProfile(
  familyId: string,
  person: FamilyPerson,
) {
  const docId = sanitizeId(person.id);
  const path = `families/${familyId}/profiles/${docId}`;
  try {
    await updateDoc(doc(db, 'families', familyId, 'profiles', docId), {
      name: person.name.trim().slice(0, BLUEPRINT_LIMITS.NAME_MAX),
      role: person.role,
      colorHex: /^#[0-9a-fA-F]{6}$/.test(person.colorHex) ? person.colorHex : '#0F766E',
      birthYear: person.birthYear && person.birthYear >= 1900 && person.birthYear <= 2035
        ? Math.floor(person.birthYear)
        : 0,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeFamilyProfile(familyId: string, profileId: string) {
  const path = `families/${familyId}/profiles/${profileId}`;
  try {
    await deleteDoc(doc(db, 'families', familyId, 'profiles', profileId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeFamilyEvents(
  familyId: string,
  onData: (events: FamilyEvent[]) => void,
): Unsubscribe {
  const path = `families/${familyId}/events`;
  const q = query(collection(db, 'families', familyId, 'events'), orderBy('startIso', 'asc'), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const items: FamilyEvent[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          title: String(data.title ?? ''),
          description: String(data.description ?? ''),
          startIso: String(data.startIso ?? ''),
          endIso: String(data.endIso ?? ''),
          allDay: Boolean(data.allDay),
          category: (data.category as FamilyEvent['category']) ?? 'family',
          memberNames: Array.isArray(data.memberNames) ? (data.memberNames as string[]) : [],
          reminderMinutes: Number(data.reminderMinutes ?? 30),
          status: (data.status as FamilyEvent['status']) ?? 'upcoming',
          googleEventId: String(data.googleEventId ?? ''),
          authorId: String(data.authorId ?? ''),
        };
      });
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path),
  );
}

export async function saveFamilyEvent(familyId: string, uid: string, event: FamilyEvent) {
  const path = `families/${familyId}/events/${event.id}`;
  const docId = sanitizeId(event.id);
  try {
    const ref = doc(db, 'families', familyId, 'events', docId);
    const payload = {
      title: event.title.trim().slice(0, BLUEPRINT_LIMITS.TITLE_MAX),
      description: event.description.trim().slice(0, BLUEPRINT_LIMITS.DESCRIPTION_MAX),
      startIso: event.startIso.slice(0, 40),
      endIso: event.endIso.slice(0, 40),
      allDay: Boolean(event.allDay),
      category: event.category,
      memberNames: event.memberNames.slice(0, BLUEPRINT_LIMITS.MEMBERS_MAX),
      reminderMinutes: Math.max(0, Math.min(10080, event.reminderMinutes)),
      status: event.status,
      googleEventId: event.googleEventId.slice(0, 160),
      authorId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateFamilyEventFields(
  familyId: string,
  eventId: string,
  updates: Partial<Pick<FamilyEvent, 'status' | 'googleEventId'>>,
) {
  const path = `families/${familyId}/events/${eventId}`;
  try {
    await updateDoc(doc(db, 'families', familyId, 'events', eventId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateFamilyEventDetails(familyId: string, event: FamilyEvent) {
  const path = `families/${familyId}/events/${event.id}`;
  try {
    await updateDoc(doc(db, 'families', familyId, 'events', event.id), {
      title: event.title.trim().slice(0, BLUEPRINT_LIMITS.TITLE_MAX),
      description: event.description.trim().slice(0, BLUEPRINT_LIMITS.DESCRIPTION_MAX),
      startIso: event.startIso.slice(0, 40),
      endIso: event.endIso.slice(0, 40),
      allDay: Boolean(event.allDay),
      category: event.category,
      memberNames: event.memberNames.slice(0, BLUEPRINT_LIMITS.MEMBERS_MAX),
      reminderMinutes: Math.max(0, Math.min(10080, event.reminderMinutes)),
      status: event.status,
      googleEventId: event.googleEventId.slice(0, 160),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeFamilyEvent(familyId: string, eventId: string) {
  const path = `families/${familyId}/events/${eventId}`;
  try {
    await deleteDoc(doc(db, 'families', familyId, 'events', eventId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeFamilyMessages(
  familyId: string,
  onData: (messages: FamilyMessage[]) => void,
): Unsubscribe {
  const path = `families/${familyId}/messages`;
  const q = query(collection(db, 'families', familyId, 'messages'), orderBy('createdAt', 'asc'), limit(60));
  return onSnapshot(
    q,
    (snap) => {
      const items: FamilyMessage[] = snap.docs.map((d) => {
        const data = d.data();
        const ts = data.createdAt as { toDate?: () => Date } | undefined;
        return {
          id: d.id,
          channel: (data.channel as FamilyMessage['channel']) ?? 'general',
          body: String(data.body ?? ''),
          authorName: String(data.authorName ?? 'Family'),
          authorId: String(data.authorId ?? ''),
          attachmentLabel: String(data.attachmentLabel ?? ''),
          createdAtIso: ts?.toDate ? ts.toDate().toISOString() : new Date().toISOString(),
        };
      });
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path),
  );
}

export async function sendFamilyMessage(
  familyId: string,
  uid: string,
  message: Omit<FamilyMessage, 'createdAtIso'>,
) {
  const docId = sanitizeId(message.id);
  const path = `families/${familyId}/messages/${docId}`;
  try {
    await setDoc(doc(db, 'families', familyId, 'messages', docId), {
      channel: message.channel,
      body: message.body.trim().slice(0, BLUEPRINT_LIMITS.MESSAGE_BODY_MAX),
      authorName: message.authorName.trim().slice(0, BLUEPRINT_LIMITS.NAME_MAX),
      authorId: uid,
      attachmentLabel: message.attachmentLabel.trim().slice(0, 120),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeFamilyBills(
  familyId: string,
  onData: (bills: FamilyBill[]) => void,
): Unsubscribe {
  const path = `families/${familyId}/bills`;
  const q = query(collection(db, 'families', familyId, 'bills'), orderBy('dueDate', 'asc'), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const items: FamilyBill[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          title: String(data.title ?? ''),
          provider: String(data.provider ?? ''),
          category: (data.category as FamilyBill['category']) ?? 'utility',
          amountCents: Number(data.amountCents ?? 0),
          previousAmountCents: Number(data.previousAmountCents ?? 0),
          dueDate: String(data.dueDate ?? ''),
          cadence: (data.cadence as FamilyBill['cadence']) ?? 'monthly',
          status: (data.status as FamilyBill['status']) ?? 'pending',
          reminderDaysBefore: Number(data.reminderDaysBefore ?? 3),
          autoPay: Boolean(data.autoPay),
          authorId: String(data.authorId ?? ''),
        };
      });
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path),
  );
}

export async function saveFamilyBill(familyId: string, uid: string, bill: FamilyBill) {
  const docId = sanitizeId(bill.id);
  const path = `families/${familyId}/bills/${docId}`;
  try {
    await setDoc(doc(db, 'families', familyId, 'bills', docId), {
      title: bill.title.trim().slice(0, BLUEPRINT_LIMITS.BILL_TITLE_MAX),
      provider: bill.provider.trim().slice(0, 100),
      category: bill.category,
      amountCents: Math.max(0, Math.round(bill.amountCents)),
      previousAmountCents: Math.max(0, Math.round(bill.previousAmountCents)),
      dueDate: bill.dueDate.slice(0, 32),
      cadence: bill.cadence,
      status: bill.status,
      reminderDaysBefore: Math.max(0, Math.min(60, bill.reminderDaysBefore)),
      autoPay: Boolean(bill.autoPay),
      authorId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function markFamilyBillPaid(familyId: string, billId: string) {
  const path = `families/${familyId}/bills/${billId}`;
  try {
    await updateDoc(doc(db, 'families', familyId, 'bills', billId), {
      status: 'paid',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateFamilyBillDetails(familyId: string, bill: FamilyBill) {
  const path = `families/${familyId}/bills/${bill.id}`;
  try {
    await updateDoc(doc(db, 'families', familyId, 'bills', bill.id), {
      title: bill.title.trim().slice(0, BLUEPRINT_LIMITS.BILL_TITLE_MAX),
      provider: bill.provider.trim().slice(0, 100),
      category: bill.category,
      amountCents: Math.max(0, Math.round(bill.amountCents)),
      previousAmountCents: Math.max(0, Math.round(bill.previousAmountCents)),
      dueDate: bill.dueDate.slice(0, 32),
      cadence: bill.cadence,
      status: bill.status,
      reminderDaysBefore: Math.max(0, Math.min(60, bill.reminderDaysBefore)),
      autoPay: Boolean(bill.autoPay),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeFamilyBill(familyId: string, billId: string) {
  const path = `families/${familyId}/bills/${billId}`;
  try {
    await deleteDoc(doc(db, 'families', familyId, 'bills', billId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeMedicalRecords(
  familyId: string,
  onData: (records: MedicalRecord[]) => void,
): Unsubscribe {
  const path = `families/${familyId}/medical`;
  const q = query(collection(db, 'families', familyId, 'medical'), orderBy('recordDate', 'desc'), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const items: MedicalRecord[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          memberName: String(data.memberName ?? ''),
          memberGroup: (data.memberGroup as MedicalRecord['memberGroup']) ?? 'parent',
          recordType: (data.recordType as MedicalRecord['recordType']) ?? 'checkup',
          title: String(data.title ?? ''),
          provider: String(data.provider ?? ''),
          recordDate: String(data.recordDate ?? ''),
          followUpDate: String(data.followUpDate ?? ''),
          encryptedPayload: String(data.encryptedPayload ?? ''),
          isEncrypted: Boolean(data.isEncrypted),
          status: (data.status as MedicalRecord['status']) ?? 'completed',
          authorId: String(data.authorId ?? ''),
        };
      });
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path),
  );
}

export async function saveMedicalRecord(
  familyId: string,
  uid: string,
  record: MedicalRecord,
) {
  const docId = sanitizeId(record.id);
  const path = `families/${familyId}/medical/${docId}`;
  try {
    await setDoc(doc(db, 'families', familyId, 'medical', docId), {
      memberName: record.memberName.trim().slice(0, BLUEPRINT_LIMITS.NAME_MAX),
      memberGroup: record.memberGroup,
      recordType: record.recordType,
      title: record.title.trim().slice(0, BLUEPRINT_LIMITS.TITLE_MAX),
      provider: record.provider.trim().slice(0, 120),
      recordDate: record.recordDate.slice(0, 32),
      followUpDate: record.followUpDate.slice(0, 32),
      encryptedPayload: record.encryptedPayload.slice(0, BLUEPRINT_LIMITS.PAYLOAD_MAX),
      isEncrypted: Boolean(record.isEncrypted),
      status: record.status,
      authorId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateMedicalRecordStatus(
  familyId: string,
  recordId: string,
  status: MedicalRecord['status'],
) {
  const path = `families/${familyId}/medical/${recordId}`;
  try {
    await updateDoc(doc(db, 'families', familyId, 'medical', recordId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateMedicalRecordDetails(familyId: string, record: MedicalRecord) {
  const path = `families/${familyId}/medical/${record.id}`;
  try {
    await updateDoc(doc(db, 'families', familyId, 'medical', record.id), {
      memberName: record.memberName.trim().slice(0, BLUEPRINT_LIMITS.NAME_MAX),
      memberGroup: record.memberGroup,
      recordType: record.recordType,
      title: record.title.trim().slice(0, BLUEPRINT_LIMITS.TITLE_MAX),
      provider: record.provider.trim().slice(0, 120),
      recordDate: record.recordDate.slice(0, 32),
      followUpDate: record.followUpDate.slice(0, 32),
      encryptedPayload: record.encryptedPayload.slice(0, BLUEPRINT_LIMITS.PAYLOAD_MAX),
      isEncrypted: Boolean(record.isEncrypted),
      status: record.status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeMedicalRecord(familyId: string, recordId: string) {
  const path = `families/${familyId}/medical/${recordId}`;
  try {
    await deleteDoc(doc(db, 'families', familyId, 'medical', recordId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeScrapbooks(
  familyId: string,
  onData: (albums: ScrapbookAlbum[]) => void,
): Unsubscribe {
  const path = `families/${familyId}/scrapbooks`;
  const q = query(collection(db, 'families', familyId, 'scrapbooks'), orderBy('eventDate', 'desc'), limit(25));
  const itemUnsubs = new Map<string, Unsubscribe>();
  const itemsByAlbum = new Map<string, ScrapbookItem[]>();
  let latestAlbumMeta: Omit<ScrapbookAlbum, 'items'>[] = [];

  const emitCombined = () => {
    onData(
      latestAlbumMeta.map((alb) => ({
        ...alb,
        items: itemsByAlbum.get(alb.id) ?? [],
      })),
    );
  };

  const unsubAlbums = onSnapshot(
    q,
    (snap) => {
      const seenIds = new Set<string>();
      latestAlbumMeta = snap.docs.map((d) => {
        const data = d.data();
        seenIds.add(d.id);
        return {
          id: d.id,
          title: String(data.title ?? ''),
          eventDate: String(data.eventDate ?? ''),
          location: String(data.location ?? ''),
          coverUrl: String(data.coverUrl ?? ''),
          summary: String(data.summary ?? ''),
          eventId: String(data.eventId ?? ''),
          authorId: String(data.authorId ?? ''),
        };
      });

      for (const [albId, unsub] of itemUnsubs.entries()) {
        if (!seenIds.has(albId)) {
          unsub();
          itemUnsubs.delete(albId);
          itemsByAlbum.delete(albId);
        }
      }

      for (const alb of latestAlbumMeta) {
        if (!itemUnsubs.has(alb.id)) {
          const itemsPath = `families/${familyId}/scrapbooks/${alb.id}/items`;
          const itemQ = query(collection(db, 'families', familyId, 'scrapbooks', alb.id, 'items'), limit(30));
          const unsubItem = onSnapshot(
            itemQ,
            (itemSnap) => {
              const items: ScrapbookItem[] = itemSnap.docs.map((it) => {
                const iv = it.data();
                return {
                  id: it.id,
                  mediaType: (iv.mediaType as ScrapbookItem['mediaType']) ?? 'photo',
                  url: String(iv.url ?? ''),
                  caption: String(iv.caption ?? ''),
                  takenAt: String(iv.takenAt ?? ''),
                  authorName: String(iv.authorName ?? 'Family'),
                  authorId: String(iv.authorId ?? ''),
                };
              });
              itemsByAlbum.set(alb.id, items);
              emitCombined();
            },
            (err) => handleFirestoreError(err, OperationType.LIST, itemsPath),
          );
          itemUnsubs.set(alb.id, unsubItem);
        }
      }

      emitCombined();
    },
    (error) => handleFirestoreError(error, OperationType.LIST, path),
  );

  return () => {
    unsubAlbums();
    for (const unsub of itemUnsubs.values()) {
      unsub();
    }
    itemUnsubs.clear();
  };
}

export async function saveScrapbookAlbum(
  familyId: string,
  uid: string,
  album: ScrapbookAlbum,
) {
  const docId = sanitizeId(album.id);
  const path = `families/${familyId}/scrapbooks/${docId}`;
  try {
    await setDoc(doc(db, 'families', familyId, 'scrapbooks', docId), {
      title: album.title.trim().slice(0, BLUEPRINT_LIMITS.TITLE_MAX),
      eventDate: album.eventDate.slice(0, 32),
      location: album.location.trim().slice(0, 120),
      coverUrl: album.coverUrl.slice(0, 500),
      summary: album.summary.trim().slice(0, BLUEPRINT_LIMITS.SUMMARY_MAX),
      eventId: album.eventId.slice(0, 128),
      authorId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function addScrapbookMediaItem(
  familyId: string,
  albumId: string,
  uid: string,
  item: ScrapbookItem,
) {
  const docId = sanitizeId(item.id);
  const path = `families/${familyId}/scrapbooks/${albumId}/items/${docId}`;
  try {
    await setDoc(doc(db, 'families', familyId, 'scrapbooks', albumId, 'items', docId), {
      mediaType: item.mediaType,
      url: item.url.slice(0, 1000),
      caption: item.caption.trim().slice(0, BLUEPRINT_LIMITS.CAPTION_MAX),
      takenAt: item.takenAt.slice(0, 40),
      authorName: item.authorName.trim().slice(0, BLUEPRINT_LIMITS.NAME_MAX),
      authorId: uid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
