"use client";
// A link and a QR code for a book's page or a list, like the share sheets in Libby. At a kiosk the QR code
// lets an employee carry on with the same book on their phone: their place follows them when they sign in.
import {useMemo,useState} from "react";
import qrcode from "qrcode-generator";
import {Check,Copy} from "lucide-react";
import {Dialog,DialogContent,DialogTitle,DialogDescription} from "@/components/ui/dialog";
import {useT} from "./i18n";

/** The address of this library with only the given parameters, for example {book: "…"}. */
export function shareUrl(params:Record<string,string>){
 const url=new URL(window.location.href);url.search="";url.hash="";
 for(const [key,value] of Object.entries(params))url.searchParams.set(key,value);
 return url.toString();
}

/** A QR code drawn as one SVG path, black on white with a quiet zone. */
export function QrCode({text,label}:{text:string;label:string}){
 const {size,path}=useMemo(()=>{
  const code=qrcode(0,"M");code.addData(text);code.make();
  const count=code.getModuleCount();let d="";
  for(let row=0;row<count;row++)for(let column=0;column<count;column++)if(code.isDark(row,column))d+=`M${column} ${row}h1v1h-1z`;
  return {size:count,path:d};
 },[text]);
 return <svg className="qr-code" viewBox={`-3 -3 ${size+6} ${size+6}`} role="img" aria-label={label} shapeRendering="crispEdges"><rect x={-3} y={-3} width={size+6} height={size+6} fill="#fff"/><path d={path} fill="#000"/></svg>;
}

export function ShareDialog({title,url,onClose}:{title:string;url:string;onClose:()=>void}){
 const {t}=useT();
 const [copied,setCopied]=useState(false),[failed,setFailed]=useState(false);
 async function copy(){
  try{await navigator.clipboard.writeText(url);setCopied(true);setFailed(false);setTimeout(()=>setCopied(false),2500);}
  catch{setFailed(true);}
 }
 return <Dialog open onOpenChange={open=>{if(!open)onClose();}}>
  <DialogContent className="share-dialog">
   <DialogTitle>{t("Share “{title}”",{title})}</DialogTitle>
   <DialogDescription>{t("Colleagues open this link after signing in. Scan the code to carry on with it on your phone.")}</DialogDescription>
   <QrCode text={url} label={t("QR code for this page")}/>
   <div className="share-link">
    <input readOnly value={url} aria-label={t("Link")} onFocus={event=>event.currentTarget.select()}/>
    <button className="primary-button" type="button" onClick={()=>void copy()}>{copied?<Check size={16}/>:<Copy size={16}/>} {copied?t("Copied"):t("Copy link")}</button>
   </div>
   {failed&&<p className="details-muted" role="status">{t("Copying isn’t allowed here. Select the link and copy it yourself.")}</p>}
  </DialogContent>
 </Dialog>;
}
