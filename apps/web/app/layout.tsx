import type {Metadata} from 'next';
import './globals.css';
export const metadata:Metadata={title:'QORGAN 360 — Центр безопасности',description:'Независимый прототип защиты переводов. Только синтетические данные.'};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="ru"><body>{children}</body></html>}
