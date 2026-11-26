import {PrismaClient} from '@prisma/client';
import {hash} from 'bcryptjs';
const db=new PrismaClient();
async function main(){
 const password=process.env.DEMO_PASSWORD;if(!password||password.length<12||password==='replace-with-a-local-demo-password')throw Error('Set DEMO_PASSWORD (at least 12 characters)');
 const passwordHash=await hash(password,12);
 for(const u of [{id:'client',name:'Алия Садыкова',email:'client@qorgan.demo',role:'CLIENT'},{id:'analyst',name:'Дана Ахметова',email:'analyst@qorgan.demo',role:'ANALYST'},{id:'admin',name:'Администратор',email:'admin@qorgan.demo',role:'ADMIN'},{id:'other',name:'Демо-получатели',email:'other@qorgan.demo',role:'CLIENT'}])await db.user.upsert({where:{id:u.id},update:{passwordHash},create:{...u,passwordHash}});
 for(const a of [{id:'acc-main',ownerId:'client',name:'Основной счёт',balance:245000000n},{id:'acc-known',ownerId:'other',name:'Алексей Ким',balance:50000000n},{id:'acc-new',ownerId:'other',name:'Мадина Омарова',balance:10000000n},{id:'acc-risk',ownerId:'other',name:'ТОО «Vector» · демо-риск',balance:0n,risky:true,chain:true}]){
 await db.$transaction(async tx=>{const existing=await tx.account.findUnique({where:{id:a.id}});if(existing)return;await tx.account.create({data:a});await tx.ledgerEntry.create({data:{transferId:'opening-'+a.id,accountId:a.id,amount:a.balance}});});
 }
}
main().finally(()=>db.$disconnect());
