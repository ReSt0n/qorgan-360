export type Status = 'DRAFT'|'RISK_CHECK'|'APPROVED'|'CHALLENGE'|'HELD'|'REJECTED'|'CANCELLED'|'EXECUTED';
export type Features = {newRecipient:boolean;unusualAmount:boolean;recentDevice:boolean;suspiciousChain:boolean;riskyRecipient:boolean;socialEngineering:boolean};
export const rules = [
 {key:'newRecipient',weight:15,label:'Новый получатель',kz:'Жаңа алушы'},
 {key:'unusualAmount',weight:25,label:'Нетипичная сумма',kz:'Әдеттен тыс сома'},
 {key:'recentDevice',weight:15,label:'Смена устройства',kz:'Құрылғы ауыстырылды'},
 {key:'suspiciousChain',weight:20,label:'Подозрительная цепочка',kz:'Күдікті операциялар тізбегі'},
 {key:'riskyRecipient',weight:40,label:'Риск получателя в демо-реестре',kz:'Демо-тізілімдегі алушы тәуекелі'},
 {key:'socialEngineering',weight:25,label:'Признаки социальной инженерии',kz:'Әлеуметтік инженерия белгілері'},
] as const;
export type Signal = {key: string;weight:number;label:string;kz:string};
export function assess(features:Features, version='v1.0') {
 if(!['v1.0','v1.1'].includes(version)) throw new Error('Unknown rule version');
 const signals:Signal[]=rules.filter(r=>features[r.key]).map(r=>({...r,weight:version==='v1.1'&&r.key==='suspiciousChain'?30:r.weight}));
 const score=Math.min(100,signals.reduce((n,s)=>n+s.weight,0));
 const status:Status=score<30?'APPROVED':score<60?'CHALLENGE':'HELD';
 return {score,status,signals,version,priority:score>=80?'HIGH':'NORMAL'};
}
const transitions:Record<Status,Status[]>={DRAFT:['RISK_CHECK'],RISK_CHECK:['APPROVED','CHALLENGE','HELD','REJECTED'],APPROVED:['EXECUTED','REJECTED'],CHALLENGE:['RISK_CHECK','CANCELLED'],HELD:['APPROVED','REJECTED','CANCELLED'],REJECTED:[],CANCELLED:[],EXECUTED:[]};
export function assertTransition(from:Status,to:Status){if(!transitions[from].includes(to))throw new Error(`Invalid transition: ${from} → ${to}`);}
export function validAmount(n:number){return Number.isSafeInteger(n)&&n>0&&n<=100_000_000_000;}
export function textRisk(text:string){return /безопасн.{0,12}сч[её]т|никому не говор|срочно.{0,30}перев|код.{0,15}(смс|sms)|қауіпсіз.{0,12}шот|шұғыл.{0,20}аудар|ешкімге айт/i.test(text);}
export type Scenario={name:string;kz:string;fraud:boolean;features:Features};
const blank:Features={newRecipient:false,unusualAmount:false,recentDevice:false,suspiciousChain:false,riskyRecipient:false,socialEngineering:false};
export const scenarios:Scenario[]=[
 {name:'Регулярный перевод',kz:'Тұрақты аударым',fraud:false,features:{...blank}},
 {name:'Новый получатель',kz:'Жаңа алушы',fraud:false,features:{...blank,newRecipient:true}},
 {name:'Крупная покупка',kz:'Ірі сатып алу',fraud:false,features:{...blank,newRecipient:true,unusualAmount:true}},
 {name:'«Безопасный счёт»',kz:'«Қауіпсіз шот»',fraud:true,features:{...blank,newRecipient:true,unusualAmount:true,socialEngineering:true}},
 {name:'Цепочка переводов',kz:'Аударымдар тізбегі',fraud:true,features:{...blank,unusualAmount:true,suspiciousChain:true}},
 {name:'Рискованный получатель',kz:'Тәуекелді алушы',fraud:true,features:{...blank,newRecipient:true,unusualAmount:true,riskyRecipient:true}},
 {name:'Новое устройство',kz:'Жаңа құрылғы',fraud:false,features:{...blank,recentDevice:true}},
 {name:'Комбинированная атака',kz:'Біріктірілген шабуыл',fraud:true,features:{...blank,newRecipient:true,recentDevice:true,suspiciousChain:true,socialEngineering:true}},
];
export function replay(version:string){const rows=scenarios.map(s=>({...s,...assess(s.features,version)}));const tp=rows.filter(s=>s.fraud&&s.status==='HELD').length;const fp=rows.filter(s=>!s.fraud&&s.status==='HELD').length;return {version,rows,precision:tp/(tp+fp||1),recall:tp/rows.filter(s=>s.fraud).length,falsePositiveRate:fp/rows.filter(s=>!s.fraud).length,held:rows.filter(s=>s.status==='HELD').length};}
