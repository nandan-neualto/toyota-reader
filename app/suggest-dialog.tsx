"use client";
// Suggesting a book for the library to get, as library catalogues offer, and hearing back about it.
import {useState} from "react";
import {Lightbulb,LoaderCircle,MessageSquareReply,Send,X} from "lucide-react";
import {Dialog,DialogContent,DialogTitle,DialogDescription} from "@/components/ui/dialog";
import type {BookEntry} from "@/lib/catalog";
import {SUGGESTION_LABELS,type Suggestion} from "@/lib/feedback.mjs";
import type {EmployeeLibrary} from "@/hooks/use-employee-library";

import {useT} from "./i18n";

export function SuggestDialog({library,books,initialTitle,onOpenBook,onClose}:{library:EmployeeLibrary;books:BookEntry[];initialTitle:string;onOpenBook:(book:BookEntry)=>void;onClose:()=>void}){
 const {t,date}=useT();
 const [form,setForm]=useState({title:initialTitle,author:"",reason:"",link:""}),[busy,setBusy]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState("");
 // A title already in the library is pointed out before it is suggested.
 const needle=form.title.trim().toLocaleLowerCase();
 const existing=needle.length>2?books.filter(book=>book.title.toLocaleLowerCase().includes(needle)).slice(0,3):[];
 async function submit(event:React.FormEvent){
  event.preventDefault();setBusy("send");setError("");setNotice("");
  try{await library.suggestBook(form);setForm({title:"",author:"",reason:"",link:""});setNotice("Thank you. The library team will look at your suggestion, and you’ll see their answer here.");}
  catch(cause){setError(cause instanceof Error?cause.message:"Your suggestion could not be sent. Try again.");}finally{setBusy("");}
 }
 async function withdraw(item:Suggestion){
  setBusy(item.id);setError("");setNotice("");
  try{await library.withdrawSuggestion(item.id);}catch(cause){setError(cause instanceof Error?cause.message:"The suggestion could not be withdrawn.");}finally{setBusy("");}
 }
 const field=(key:keyof typeof form,value:string)=>setForm(current=>({...current,[key]:value}));
 return <Dialog open onOpenChange={open=>{if(!open&&!busy)onClose();}}>
  <DialogContent className="suggest-dialog">
   <DialogTitle>{t("Suggest a book")}</DialogTitle>
   <DialogDescription>{t("Can’t find a book you need? Tell the library team, and they’ll let you know what they decide.")}</DialogDescription>
   <form onSubmit={submit} className="suggest-form">
    <label className="suggest-wide">{t("Title")}<input required maxLength={200} value={form.title} onChange={event=>field("title",event.target.value)}/></label>
    {existing.length>0&&<div className="suggest-existing suggest-wide" role="status"><span>{t("Already in the library:")}</span>{existing.map(book=><button key={book.id} type="button" className="link-button" onClick={()=>{onClose();onOpenBook(book);}}>{book.title}</button>)}</div>}
    <label>{t("Author")}<input maxLength={200} value={form.author} onChange={event=>field("author",event.target.value)}/></label>
    <label><span>{t("Link")} <small>{t("(optional)")}</small></span><input type="url" maxLength={500} value={form.link} placeholder={t("https://")} onChange={event=>field("link",event.target.value)}/></label>
    <label className="suggest-wide"><span>{t("Why would it help?")} <small>{t("(optional)")}</small></span><textarea rows={3} maxLength={1000} value={form.reason} placeholder={t("For example: our team is starting a kaizen project")} onChange={event=>field("reason",event.target.value)}/></label>
    {error&&<p className="library-alert suggest-wide" role="alert">{t(error)}</p>}{notice&&<p className="shelf-notice suggest-wide" role="status">{t(notice)}</p>}
    <div className="suggest-wide"><button className="primary-button" disabled={!!busy||!form.title.trim()}>{busy==="send"?<LoaderCircle size={16} className="reader-spinner"/>:<Send size={16}/>} {t("Send suggestion")}</button></div>
   </form>
   {library.suggestions.length>0&&<section className="suggest-mine" aria-labelledby="suggest-mine-title">
    <h3 id="suggest-mine-title">{t("Your suggestions")}</h3>
    <ul>{library.suggestions.map(item=>{const book=item.bookId?books.find(entry=>entry.id===item.bookId):undefined;return <li key={item.id}>
     <div><strong>{item.title}</strong>{item.author&&<small>{item.author}</small>}<small>{t("Sent {date}",{date:date(item.createdAt)})}</small></div>
     <span className={"suggest-status is-"+item.status}>{SUGGESTION_LABELS[item.status]}</span>
     {item.response&&<p className="suggest-response"><MessageSquareReply size={14}/> {item.response}</p>}
     <div className="suggest-item-actions">{book&&<button type="button" className="toolbar-button" onClick={()=>{onClose();onOpenBook(book);}}>{t("Open the book")}</button>}{item.status==="new"&&<button type="button" className="toolbar-button" disabled={!!busy} onClick={()=>void withdraw(item)}>{busy===item.id?<LoaderCircle size={15} className="reader-spinner"/>:<X size={15}/>} {t("Withdraw")}</button>}</div>
    </li>;})}</ul>
   </section>}
  </DialogContent>
 </Dialog>;
}

/** A notice on the shelf when the library answers one of the employee's suggestions. */
export function SuggestionNotices({library,books,onOpenBook,onShowAll}:{library:EmployeeLibrary;books:BookEntry[];onOpenBook:(book:BookEntry)=>void;onShowAll:()=>void}){
 const {t}=useT();
 const fresh=library.suggestions.filter(item=>!item.notified);
 if(!fresh.length)return null;
 return <section className="loan-notices" aria-label={t("Answers to your suggestions")}>{fresh.map(item=>{const book=item.bookId?books.find(entry=>entry.id===item.bookId):undefined;return <div key={item.id} className="loan-notice is-suggestion">
  <Lightbulb size={19} aria-hidden="true"/>
  <div><strong>{item.status==="added"?`“${item.title}” is now in the library`:item.status==="ordered"?`The library is getting “${item.title}”`:item.status==="declined"?`The library won’t be getting “${item.title}” for now`:`The library replied about “${item.title}”`}</strong>{item.response&&<p>{item.response}</p>}</div>
  {book?<button className="toolbar-button" onClick={()=>{void library.markSuggestionSeen(item.id);onOpenBook(book);}}>{t("Open the book")}</button>:<button className="toolbar-button" onClick={()=>{void library.markSuggestionSeen(item.id);onShowAll();}}>{t("See your suggestions")}</button>}
  <button className="icon-button" aria-label={t("Dismiss: {title}",{title:item.title})} onClick={()=>void library.markSuggestionSeen(item.id)}><X size={17}/></button>
 </div>;})}</section>;
}
