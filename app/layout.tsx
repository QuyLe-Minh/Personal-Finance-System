import type {Metadata} from 'next';
import './globals.css';
export const metadata:Metadata={title:'Finance',description:'Private, local-first personal finance dashboard'};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>;}
