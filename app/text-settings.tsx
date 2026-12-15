"use client";
// Text settings, as Libby and Kavita offer: font (including Atkinson Hyperlegible for low vision and OpenDyslexic),
// line spacing, margins, justified text, a reading ruler and two pages side by side. They apply to e-books and to
// PDF text view, and are saved with the employee's account; guests keep them on this device.
import {useCallback,useEffect,useState} from "react";
import {Switch} from "@/components/ui/switch";
import type {EmployeeLibrary} from "@/hooks/use-employee-library";
import {DEFAULT_READER_SETTINGS,READER_FONT_STACKS,READER_FONTS,readReaderSettings,type ReaderFont,type ReaderSettings} from "@/lib/reader-settings.mjs";
import {msg} from "@/lib/i18n.mjs";
import {useT} from "./i18n";

const KEY="toyota-library-reader-settings";
const fontNames:Record<ReaderFont,string>={book:msg("Book"),serif:msg("Serif"),sans:msg("Sans"),hyperlegible:msg("Hyperlegible"),dyslexic:msg("Dyslexia-friendly")};
const fontHints:Record<ReaderFont,string>={book:msg("The book’s own look"),serif:msg("Classic print"),sans:msg("Clean and plain"),hyperlegible:msg("Atkinson Hyperlegible, for low vision"),dyslexic:msg("OpenDyslexic")};
const levels=[msg("Compact"),msg("Medium"),msg("Wide")];

/** The employee's reading settings: from their account when signed in, otherwise from this device. */
export function useReaderSettings(library:EmployeeLibrary):[ReaderSettings,(change:Partial<ReaderSettings>)=>void]{
 const [local,setLocal]=useState<ReaderSettings>(DEFAULT_READER_SETTINGS),[touched,setTouched]=useState(false);
 useEffect(()=>{const timer=setTimeout(()=>{try{const saved=localStorage.getItem(KEY);if(saved)setLocal(readReaderSettings(saved));}catch{}},0);return()=>clearTimeout(timer);},[]);
 const account=library.user?.readerSettings,saveSettings=library.saveSettings,signedIn=!!library.user;
 const settings=touched||!account?local:account;
 const change=useCallback((update:Partial<ReaderSettings>)=>{
  const next={...settings,...update};setLocal(next);setTouched(true);
  try{localStorage.setItem(KEY,JSON.stringify(next));}catch{}
  if(signedIn)void saveSettings({readerSettings:next}).catch(()=>{});
 },[settings,signedIn,saveSettings]);
 return [settings,change];
}

function Levels({id,label,value,onChange}:{id:string;label:string;value:1|2|3;onChange:(value:1|2|3)=>void}){
 const {t}=useT();
 return <div className="setting-group"><span className="setting-label" id={id}>{label}</span><div className="text-levels" role="radiogroup" aria-labelledby={id}>{([1,2,3] as const).map(level=><button key={level} type="button" role="radio" aria-checked={value===level} onClick={()=>onChange(level)}>{t(levels[level-1])}</button>)}</div></div>;
}

export function TextSettings({settings,onChange,format}:{settings:ReaderSettings;onChange:(change:Partial<ReaderSettings>)=>void;format:"pdf"|"epub"}){
 const {t}=useT();
 return <div className="text-settings">
  <div className="setting-group"><span className="setting-label" id="font-label">{t("Font")}</span>
   <div className="font-choices" role="radiogroup" aria-labelledby="font-label">{READER_FONTS.map(font=><button key={font} type="button" role="radio" aria-checked={settings.font===font} onClick={()=>onChange({font})}><span className="font-sample" style={{fontFamily:READER_FONT_STACKS[font]||"Georgia, serif"}} aria-hidden="true">Aa</span><span><strong>{t(fontNames[font])}</strong><small>{t(fontHints[font])}</small></span></button>)}</div>
   {format==="pdf"&&<p>{t("Fonts, spacing and margins apply in text view.")}</p>}
  </div>
  <Levels id="spacing-label" label={t("Line spacing")} value={settings.spacing} onChange={spacing=>onChange({spacing})}/>
  <Levels id="margins-label" label={t("Margins")} value={settings.margins} onChange={margins=>onChange({margins})}/>
  <div className="setting-switch"><div><label htmlFor="justify-text">{t("Justify text")}</label><p>{t("Straight edges on both sides.")}</p></div><Switch id="justify-text" checked={settings.justify} onCheckedChange={justify=>onChange({justify})}/></div>
  <div className="setting-switch"><div><label htmlFor="reading-ruler">{t("Reading ruler")}</label><p>{t("A band that follows your pointer to keep your place in the line.")}</p></div><Switch id="reading-ruler" checked={settings.ruler} onCheckedChange={ruler=>onChange({ruler})}/></div>
  {format==="epub"&&<div className="setting-switch"><div><label htmlFor="two-pages">{t("Two pages on wide screens")}</label><p>{t("Like an open book, when the window is wide enough.")}</p></div><Switch id="two-pages" checked={settings.spread} onCheckedChange={spread=>onChange({spread})}/></div>}
 </div>;
}
