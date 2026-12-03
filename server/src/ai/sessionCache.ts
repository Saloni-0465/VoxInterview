import { Redis } from 'ioredis';
import type { SessionContext } from './interviewer.js';

const redisUrl=process.env.REDIS_URL;
export const sessionCache=redisUrl?new Redis(redisUrl,{lazyConnect:true,maxRetriesPerRequest:1,enableOfflineQueue:false}):null;
if(sessionCache){sessionCache.on('error',(error:Error)=>console.warn('Redis session cache unavailable:',error.message));}
export async function cacheSession(sessionId:string,context:SessionContext){
  if(!sessionCache)return;
  try{if(sessionCache.status==='wait')await sessionCache.connect();await sessionCache.set(`vox:session:${sessionId}`,JSON.stringify(context),'EX',Math.max(3600,context.duration*60+3600));}
  catch(error){console.warn('Could not update Redis session cache:',error instanceof Error?error.message:'Unknown Redis error');}
}
