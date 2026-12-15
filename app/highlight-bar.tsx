"use client";
// The highlight toolbar, as Kindle shows it: after selecting text, choose a colour; a highlight can then take a note,
// change colour, be copied or be removed. It sits above the reader's bottom bar.
import {useState} from "react";
import {Copy,Highlighter,StickyNote,Trash2,X} from "lucide-react";
import {HIGHLIGHT_COLORS,HIGHLIGHT_NOTE,type Highlight,type HighlightColor} from "@/lib/highlights.mjs";
import {msg} from "@/lib/i18n.mjs";
import {useT} from "./i18n";

export const HIGHLIGHT_FILLS:Record<HighlightColor,string>={yellow:"#ffd84d",green:"#86dc98",blue:"#86c8ff",pink:"#ff9fc8"};
const colorNames:Record<HighlightColor,string>={yellow:msg("yellow"),green:msg("green"),blue:msg("blue"),pink:msg("pink")};
export type Selection={text:string;cfi?:string;page?:number;start?:number;end?:number};

type Props={selection:Selection|null;highlight:Highlight|null;full:boolean;onCreate:(color:HighlightColor)=>void;onChange:(change:Partial<Highlight>)=>void;onRemove:()=>void;onClose:()=>void};

export function HighlightBar({selection,highlight,full,onCreate,onChange,onRemove,onClose}:Props){
 const {t}=useT(),[noting,setNoting]=useState(false),[draft,setDraft]=useState(highlight?.note||""),[copied,setCopied]=useState(false);
 const text=highlight?.text||selection?.text||"";
 if(!selection&&!highlight)return null;
 async function copy(){try{await navigator.clipboard.writeText(text);setCopied(true);setTimeout(()=>setCopied(false),1500);}catch{}}
 return <div className="highlight-bar" role="dialog" aria-label={highlight?t("Highlight"):t("Highlight the selected text")}>
  <p className="highlight-bar-text">“{text.length>140?text.slice(0,140)+"…":text}”</p>
  <div className="highlight-bar-row">
   {full&&!highlight?<span className="highlight-bar-limit">{t("This book has 500 highlights, the most it can keep.")}</span>
    :<div className="highlight-colors" role="group" aria-label={t("Colour")}>{HIGHLIGHT_COLORS.map(color=><button key={color} type="button" className="highlight-swatch" style={{background:HIGHLIGHT_FILLS[color]}} aria-pressed={highlight?.color===color} aria-label={highlight?t("Change to {color}",{color:t(colorNames[color])}):t("Highlight in {color}",{color:t(colorNames[color])})} onClick={()=>highlight?onChange({color}):onCreate(color)}>{!highlight&&color==="yellow"&&<Highlighter size={15} aria-hidden="true"/>}</button>)}</div>}
   {highlight&&<button type="button" className="toolbar-button" aria-expanded={noting} onClick={()=>{setDraft(highlight.note);setNoting(open=>!open);}}><StickyNote size={15}/> {highlight.note?t("Edit note"):t("Add note")}</button>}
   <button type="button" className="toolbar-button" onClick={()=>void copy()}><Copy size={15}/> {copied?t("Copied"):t("Copy")}</button>
   {highlight&&<button type="button" className="toolbar-button" onClick={onRemove}><Trash2 size={15}/> {t("Remove")}</button>}
   <button type="button" className="icon-button" aria-label={t("Close")} onClick={onClose}><X size={17}/></button>
  </div>
  {highlight&&!noting&&highlight.note&&<p className="highlight-bar-note">{highlight.note}</p>}
  {highlight&&noting&&<form className="highlight-bar-form" onSubmit={event=>{event.preventDefault();onChange({note:draft.trim()});setNoting(false);}}>
   <label><span className="sr-only">{t("Note")}</span><textarea rows={2} maxLength={HIGHLIGHT_NOTE} value={draft} autoFocus placeholder={t("Your thoughts on this passage")} onChange={event=>setDraft(event.target.value)}/></label>
   <button className="toolbar-button">{t("Save note")}</button>
  </form>}
 </div>;
}
