import {PrismaClient} from '@prisma/client';
import {Queue,Worker} from 'bullmq';
const db=new PrismaClient();const url=new URL(process.env.REDIS_URL||'redis://localhost:6379');const connection={host:url.hostname,port:Number(url.port||6379),db:Number(url.pathname.slice(1)||0),...(url.password?{password:url.password}:{}),maxRetriesPerRequest:null};
const queue=new Queue('notifications',{connection});
const worker=new Worker('notifications',async job=>{const payload=job.data;await db.notification.upsert({where:{id:job.id!},create:{id:job.id!,ownerId:payload.ownerId,payload},update:{}});},{connection,concurrency:4});
worker.on('error',e=>console.error('Notification worker error:',e.message));queue.on('error',e=>console.error('Queue unavailable:',e.message));
let running=false;
const timer=setInterval(async()=>{if(running)return;running=true;try{for(const row of await db.outboxEvent.findMany({where:{delivered:false},orderBy:{createdAt:'asc'},take:100})){await queue.add('transfer-update',row.payload as any,{jobId:row.id,attempts:5,backoff:{type:'exponential',delay:1000},removeOnComplete:false,removeOnFail:false});await db.outboxEvent.update({where:{id:row.id},data:{delivered:true}});}}catch(e){console.error('Outbox pending; will retry:',(e as Error).message)}finally{running=false}},2000);
async function stop(){clearInterval(timer);await worker.close();await queue.close();await db.$disconnect();process.exit(0)}process.on('SIGTERM',stop);process.on('SIGINT',stop);
