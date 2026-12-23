import {parseFiles} from './calendarFiles'
self.onmessage=({data})=>{
 try{self.postMessage({rows:parseFiles(data.bytes,data.zip,data.from,data.to)})}
 catch(e){self.postMessage({error:e instanceof Error?e.message:'Invalid calendar'})}
}
