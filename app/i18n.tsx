"use client";
// The interface language. Screens call t("English text"); Hindi and Kannada come from their dictionaries,
// and anything not yet translated shows in English.
import {createContext,Fragment,useCallback,useContext,useEffect,useMemo,useState,type ReactNode} from "react";
import {formatDate,formatNumber,isLocale,LOCALE_NAMES,LOCALES,preferredLocale,translate,translatePlural,type Dictionary,type Locale,type MessageVars} from "@/lib/i18n.mjs";
import hi from "@/messages/hi.json";
import kn from "@/messages/kn.json";

const dictionaries:Record<Locale,Dictionary|undefined>={en:undefined,hi:hi as Dictionary,kn:kn as Dictionary};
const STORAGE="toyota-library-locale";
type RichVars=Record<string,ReactNode>;
export type Translator={
 locale:Locale;
 /** Translates English text; {name} placeholders are filled from vars. */
 t:(text:string,vars?:MessageVars)=>string;
 /** Chooses the singular or plural for a count; {count} is filled in. */
 tn:(count:number,one:string,other:string,vars?:MessageVars)=>string;
 /** Like t, but placeholders may be elements, for example a bold title. */
 rich:(text:string,vars:RichVars)=>ReactNode;
 date:(value:string|Date,options?:Intl.DateTimeFormatOptions)=>string;
 number:(value:number)=>string;
 setLocale:(locale:Locale)=>void;
};

function makeTranslator(locale:Locale,setLocale:(locale:Locale)=>void):Translator{
 const dictionary=dictionaries[locale];
 const t=(text:string,vars?:MessageVars)=>translate(dictionary,locale,text,vars);
 return {
  locale,setLocale,t,
  tn:(count,one,other,vars)=>translatePlural(dictionary,locale,count,one,other,vars),
  rich:(text,vars)=>{
   const template=translate(dictionary,locale,text);
   return template.split(/(\{\w+\})/g).map((part,index)=>{const name=/^\{(\w+)\}$/.exec(part)?.[1];return <Fragment key={index}>{name&&name in vars?vars[name]:part}</Fragment>;});
  },
  date:(value,options)=>formatDate(value,locale,options),
  number:value=>formatNumber(value,locale),
 };
}

const LocaleContext=createContext<Translator>(makeTranslator("en",()=>{}));
export const useT=()=>useContext(LocaleContext);

function storedLocale():Locale{
 try{const saved=localStorage.getItem(STORAGE);if(isLocale(saved))return saved;}catch{}
 return typeof navigator==="undefined"?"en":preferredLocale(navigator.languages||[]);
}

/**
 * Provides the language. A signed-in employee's saved choice wins; otherwise the device's last choice, then the browser's.
 * onSave stores a new choice with the account.
 */
export function LocaleProvider({userLocale,onSave,children}:{userLocale?:Locale|null;onSave?:(locale:Locale)=>Promise<void>;children:ReactNode}){
 const [locale,setLocaleState]=useState<Locale>("en");
 // Read the device's choice after the first render, so the prerendered page and the browser agree.
 useEffect(()=>{const start=setTimeout(()=>setLocaleState(storedLocale()),0);return()=>clearTimeout(start);},[]);
 useEffect(()=>{if(!userLocale)return;const adopt=setTimeout(()=>{setLocaleState(userLocale);try{localStorage.setItem(STORAGE,userLocale);}catch{}},0);return()=>clearTimeout(adopt);},[userLocale]);
 useEffect(()=>{document.documentElement.lang=locale;},[locale]);
 const setLocale=useCallback((next:Locale)=>{setLocaleState(next);try{localStorage.setItem(STORAGE,next);}catch{}void onSave?.(next).catch(()=>{});},[onSave]);
 const value=useMemo(()=>makeTranslator(locale,setLocale),[locale,setLocale]);
 return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

/** English · हिन्दी · ಕನ್ನಡ, each written in its own script. */
export function LanguagePicker({className=""}:{className?:string}){
 const {locale,setLocale,t}=useT();
 return <div className={"language-picker "+className} role="group" aria-label={t("Language")}>
  {LOCALES.map(code=><button key={code} type="button" lang={code} aria-pressed={locale===code} onClick={()=>setLocale(code)}>{LOCALE_NAMES[code]}</button>)}
 </div>;
}
