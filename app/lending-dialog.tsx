"use client";
// Borrowing for employees: the lending dialog, availability lines on book cards, and notices about loans.
import {useState} from "react";
import {AlarmClock,BookOpen,CalendarClock,Clock3,LoaderCircle,MapPin,RotateCcw,Undo2,Users,X} from "lucide-react";
import {Dialog,DialogContent,DialogTitle,DialogDescription} from "@/components/ui/dialog";
import type {BookEntry} from "@/lib/catalog";
import {loanReminders,type Loan,type LoanReminder} from "@/lib/lending.mjs";
import type {EmployeeLibrary} from "@/hooks/use-employee-library";

import {useT,type Translator} from "./i18n";
const copies=({tn}:Translator,count:number)=>tn(count,"{count} copy","{count} copies");
const dayOf=({date}:Translator)=>(iso?:string)=>iso?date(iso):"";

/** One short line for a book card: the employee's own loan, or how many copies are free. */
export function lendingLine(book:BookEntry,loan:Loan|undefined,translator:Translator){
 const {t}=translator,day=dayOf(translator),lending=book.lending;if(!lending)return "";
 if(loan?.status==="active")return loan.dueAt&&loan.dueAt<new Date().toISOString()?t("Overdue since {date}",{date:day(loan.dueAt)}):t("On loan until {date}",{date:day(loan.dueAt)});
 if(loan?.status==="ready")return t("Ready to collect by {date}",{date:day(loan.dueAt)});
 if(loan?.status==="waiting")return t("Waiting · number {position} in line",{position:loan.position??""});
 const kind=lending.kind==="print"?t("Printed")+" · ":"";
 return kind+(lending.available?t("{available} of {copies} available",{available:lending.available,copies:copies(translator,lending.copies)}):lending.waiting?t("All on loan · {count} waiting",{count:lending.waiting}):t("All on loan"));
}

export function LendingDialog({book,library,onRead,onClose}:{book:BookEntry;library:EmployeeLibrary;onRead:(book:BookEntry)=>void;onClose:()=>void}){
 const translator=useT(),{t,tn}=translator,day=dayOf(translator);
 const [busy,setBusy]=useState(""),[error,setError]=useState("");
 const lending=book.lending,loan=library.loans.find(item=>item.bookId===book.id),print=lending?.kind==="print";
 async function act(name:string,run:()=>Promise<unknown>){setBusy(name);setError("");try{await run();}catch(cause){setError(cause instanceof Error?cause.message:"Something went wrong. Try again.");}finally{setBusy("");}}
 if(!lending)return null;
 const spinner=(name:string)=>busy===name?<LoaderCircle size={17} className="reader-spinner"/>:null;
 return <Dialog open onOpenChange={open=>{if(!open&&!busy)onClose();}}>
  <DialogContent className="lending-dialog">
   <div className="lending-book">
    {book.cover?<img src={book.cover} alt=""/>:<span className="lending-cover" aria-hidden="true"><BookOpen size={22}/></span>}
    <div><DialogTitle>{book.title}</DialogTitle><DialogDescription>{book.author}</DialogDescription>
     <ul className="lending-facts">
      <li><Users size={15}/>{print?t("Printed book"):t("Licensed e-book")} · {copies(translator,lending.copies)}</li>
      <li><CalendarClock size={15}/>{tn(lending.loanDays,"{count}-day loans","{count}-day loans")}</li>
      {print&&lending.location&&<li><MapPin size={15}/>{lending.location}</li>}
     </ul>
    </div>
   </div>
   {book.description&&<p className="lending-description">{book.description}</p>}
   <div className={"lending-status"+(loan?" is-mine":"")} role="status">
    {loan?.status==="active"?<><strong>{print?t("This copy is with you."):t("This book is on loan to you.")}</strong><span>{loan.dueAt&&loan.dueAt<new Date().toISOString()?t("It was due on {date}.",{date:day(loan.dueAt)}):print?t("Return it by {date}.",{date:day(loan.dueAt)}):t("It returns itself by {date}.",{date:day(loan.dueAt)})}{loan.canRenew?"":" "+(lending.waiting>0?t("Someone is waiting for it, so it can't be renewed."):t("It can't be renewed again."))}</span></>
     :loan?.status==="ready"?<><strong>{t("A copy is set aside for you.")}</strong><span>{t("Collect it from {place} by {date}.",{place:lending.location||t("the library desk"),date:day(loan.dueAt)})}</span></>
     :loan?.status==="waiting"?<><strong>{t("You’re number {position} in line.",{position:loan.position??""})}</strong><span>{print?t("We'll set a copy aside when one comes back. You'll see a notice here."):t("The book is lent to you automatically when a copy comes back. You'll see a notice here.")}</span></>
     :lending.available?<><strong>{t("{copies} available now.",{copies:copies(translator,lending.available)})}</strong><span>{print?tn(lending.pickupDays??3,"Request it and a copy is kept for you at {place} for {count} day.","Request it and a copy is kept for you at {place} for {count} days.",{place:lending.location||t("the library desk")}):t("Borrow it to read for {days} days. It returns itself when the loan ends.",{days:lending.loanDays})}</span></>
     :<><strong>{t("Every copy is on loan.")}</strong><span>{lending.waiting?tn(lending.waiting,"{count} person is waiting.","{count} people are waiting.")+" ":""}{t("Join the waiting list to be next in line.")}</span></>}
   </div>
   {error&&<p className="library-alert" role="alert">{t(error)}</p>}
   <div className="lending-actions">
    {loan?.status==="active"&&!print&&<button className="primary-button" onClick={()=>{onClose();onRead(book);}}><BookOpen size={17}/> {t("Read now")}</button>}
    {loan?.status==="active"&&loan.canRenew&&<button className="toolbar-button" disabled={!!busy} onClick={()=>void act("renew",()=>library.renewLoan(loan.id))}>{spinner("renew")||<RotateCcw size={16}/>} {t("Renew for {days} days",{days:lending.loanDays})}</button>}
    {loan?.status==="active"&&!print&&<button className="toolbar-button" disabled={!!busy} onClick={()=>void act("return",async()=>{await library.returnLoan(loan.id);onClose();})}>{spinner("return")||<Undo2 size={16}/>} {t("Return early")}</button>}
    {(loan?.status==="ready"||loan?.status==="waiting")&&<button className="toolbar-button" disabled={!!busy} onClick={()=>void act("cancel",async()=>{await library.cancelLoan(loan.id);})}>{spinner("cancel")||<X size={16}/>} {loan.status==="ready"?t("Cancel request"):t("Leave waiting list")}</button>}
    {!loan&&<button className="primary-button" disabled={!!busy} onClick={()=>void act("borrow",async()=>{const loans=await library.borrow(book.id);const mine=loans.find(item=>item.bookId===book.id);if(mine?.status==="active"&&!print){onClose();onRead(book);}})}>{spinner("borrow")||(lending.available?<BookOpen size={17}/>:<Clock3 size={17}/>)} {lending.available?(print?t("Request a copy"):t("Borrow for {days} days",{days:lending.loanDays})):t("Join waiting list")}</button>}
   </div>
  </DialogContent>
 </Dialog>;
}

// Dismissed reminders are remembered per employee on this device, for that due date only.
const reminderKey=(id:string)=>"toyota-library-loan-reminders:"+id;
const reminderTag=({loan,kind}:LoanReminder)=>`${loan.id}:${loan.dueAt}:${kind}`;
const readHidden=(id?:string)=>{if(!id||typeof window==="undefined")return [] as string[];try{const value=JSON.parse(localStorage.getItem(reminderKey(id))||"[]");return Array.isArray(value)?value.filter((item):item is string=>typeof item==="string"):[];}catch{return [];}};
function reminderText({loan,kind}:LoanReminder,book:BookEntry,translator:Translator){
 const {t}=translator,print=book.format==="print",place=book.lending?.location||t("the library desk"),date=dayOf(translator)(loan.dueAt),title=book.title;
 if(kind==="collect-soon")return {title:t("Collect “{title}” by {date}",{title,date}),detail:t("Your copy is kept at {place} until then.",{place})};
 if(kind==="overdue")return {title:t("“{title}” was due back on {date}",{title,date}),detail:t("Please return it to {place} as soon as you can.",{place})};
 return {title:print?t("“{title}” is due back on {date}",{title,date}):t("“{title}” returns itself on {date}",{title,date}),detail:loan.canRenew?t("Renew it if you need more time."):print?t("Return it to {place}.",{place}):t("Finish it before then, or borrow it again later.")};
}

/**
 * Notices about loans: a book lent from the waiting list or a copy set aside while the employee was away,
 * and reminders for loans due back soon, overdue printed copies, and copies to collect.
 */
export function LoanNotices({library,books,onOpen}:{library:EmployeeLibrary;books:BookEntry[];onOpen:(book:BookEntry)=>void}){
 const translator=useT(),{t}=translator,day=dayOf(translator);
 const userId=library.user?.id,[hidden,setHidden]=useState<string[]>(()=>readHidden(userId)),[busy,setBusy]=useState(""),[error,setError]=useState("");
 const fresh=library.loans.filter(loan=>!loan.notified&&loan.status!=="waiting");
 const reminders=loanReminders(library.loans).filter(reminder=>!hidden.includes(reminderTag(reminder)));
 function hide(reminder:LoanReminder){const next=[...hidden,reminderTag(reminder)].slice(-100);setHidden(next);if(userId)try{localStorage.setItem(reminderKey(userId),JSON.stringify(next));}catch{}}
 async function renew(loan:Loan){setBusy(loan.id);setError("");try{await library.renewLoan(loan.id);}catch(cause){setError(cause instanceof Error?cause.message:"The loan could not be renewed. Try again.");}finally{setBusy("");}}
 if(!fresh.length&&!reminders.length)return null;
 return <section className="loan-notices" aria-label={t("Loan updates")}>{error&&<p className="library-alert" role="alert">{t(error)}</p>}{reminders.map(reminder=>{const {loan,kind}=reminder,book=books.find(item=>item.id===loan.bookId);if(!book)return null;const text=reminderText(reminder,book,translator);return <div key={reminderTag(reminder)} className={"loan-notice is-reminder"+(kind==="overdue"?" is-overdue":"")}>
  <AlarmClock size={19} aria-hidden="true"/>
  <div><strong>{text.title}</strong><p>{text.detail}</p></div>
  {loan.status==="active"&&loan.canRenew&&<button className="toolbar-button" disabled={!!busy} onClick={()=>void renew(loan)}>{busy===loan.id?<LoaderCircle size={16} className="reader-spinner"/>:<RotateCcw size={16}/>} {t("Renew")}</button>}
  {loan.status==="active"&&book.format!=="print"&&<button className="toolbar-button" onClick={()=>onOpen(book)}>{t("Read now")}</button>}
  <button className="icon-button" aria-label={t("Dismiss reminder: {title}",{title:book.title})} onClick={()=>hide(reminder)}><X size={17}/></button>
 </div>;})}{fresh.map(loan=>{const book=books.find(item=>item.id===loan.bookId);if(!book)return null;return <div key={loan.id} className="loan-notice">
  <CalendarClock size={19} aria-hidden="true"/>
  <div><strong>{loan.status==="ready"?t("A copy of “{title}” is set aside for you",{title:book.title}):t("“{title}” is now on loan to you",{title:book.title})}</strong><p>{loan.status==="ready"?t("Collect it from {place} by {date}.",{place:book.lending?.location||t("the library desk"),date:day(loan.dueAt)}):t("You can read it until {date}.",{date:day(loan.dueAt)})}</p></div>
  {loan.status==="active"&&book.format!=="print"&&<button className="toolbar-button" onClick={()=>{void library.markLoanSeen(loan.id);onOpen(book);}}>{t("Read now")}</button>}
  <button className="icon-button" aria-label={t("Dismiss: {title}",{title:book.title})} onClick={()=>void library.markLoanSeen(loan.id)}><X size={17}/></button>
 </div>;})}</section>;
}
