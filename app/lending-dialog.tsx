"use client";
// Borrowing for employees: the lending dialog, availability lines on book cards, and notices about loans.
import {useState} from "react";
import {BookOpen,CalendarClock,Clock3,LoaderCircle,MapPin,RotateCcw,Undo2,Users,X} from "lucide-react";
import {Dialog,DialogContent,DialogTitle,DialogDescription} from "@/components/ui/dialog";
import type {BookEntry} from "@/lib/catalog";
import type {Loan} from "@/lib/lending.mjs";
import type {EmployeeLibrary} from "@/hooks/use-employee-library";

const day=(iso?:string)=>iso?new Date(iso).toLocaleDateString(undefined,{day:"numeric",month:"short",year:"numeric"}):"";
const copies=(count:number)=>`${count} ${count===1?"copy":"copies"}`;

/** One short line for a book card: the employee's own loan, or how many copies are free. */
export function lendingLine(book:BookEntry,loan?:Loan){
 const lending=book.lending;if(!lending)return "";
 if(loan?.status==="active")return loan.dueAt&&loan.dueAt<new Date().toISOString()?`Overdue since ${day(loan.dueAt)}`:`On loan until ${day(loan.dueAt)}`;
 if(loan?.status==="ready")return `Ready to collect by ${day(loan.dueAt)}`;
 if(loan?.status==="waiting")return `Waiting · number ${loan.position} in line`;
 const kind=lending.kind==="print"?"Printed · ":"";
 return lending.available?`${kind}${lending.available} of ${copies(lending.copies)} available`:`${kind}All on loan${lending.waiting?` · ${lending.waiting} waiting`:""}`;
}

export function LendingDialog({book,library,onRead,onClose}:{book:BookEntry;library:EmployeeLibrary;onRead:(book:BookEntry)=>void;onClose:()=>void}){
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
      <li><Users size={15}/>{print?"Printed book":"Licensed e-book"} · {copies(lending.copies)}</li>
      <li><CalendarClock size={15}/>{lending.loanDays}-day loans</li>
      {print&&lending.location&&<li><MapPin size={15}/>{lending.location}</li>}
     </ul>
    </div>
   </div>
   {book.description&&<p className="lending-description">{book.description}</p>}
   <div className={"lending-status"+(loan?" is-mine":"")} role="status">
    {loan?.status==="active"?<><strong>{print?"This copy is with you.":"This book is on loan to you."}</strong><span>{loan.dueAt&&loan.dueAt<new Date().toISOString()?`It was due on ${day(loan.dueAt)}.`:`${print?"Return it":"It returns itself"} by ${day(loan.dueAt)}.`}{!loan.canRenew&&loan.renewals<2&&lending.waiting>0?" Someone is waiting for it, so it can't be renewed.":""}</span></>
     :loan?.status==="ready"?<><strong>A copy is set aside for you.</strong><span>Collect it from {lending.location||"the library desk"} by {day(loan.dueAt)}.</span></>
     :loan?.status==="waiting"?<><strong>You’re number {loan.position} in line.</strong><span>{print?"We'll set a copy aside when one comes back. You'll see a notice here.":"The book is lent to you automatically when a copy comes back. You'll see a notice here."}</span></>
     :lending.available?<><strong>{copies(lending.available)} available now.</strong><span>{print?`Request it and a copy is kept for you at ${lending.location||"the library desk"} for 3 days.`:`Borrow it to read for ${lending.loanDays} days. It returns itself when the loan ends.`}</span></>
     :<><strong>Every copy is on loan.</strong><span>{lending.waiting?`${lending.waiting} ${lending.waiting===1?"person is":"people are"} waiting. `:""}Join the waiting list to be next in line.</span></>}
   </div>
   {error&&<p className="library-alert" role="alert">{error}</p>}
   <div className="lending-actions">
    {loan?.status==="active"&&!print&&<button className="primary-button" onClick={()=>{onClose();onRead(book);}}><BookOpen size={17}/> Read now</button>}
    {loan?.status==="active"&&loan.canRenew&&<button className="toolbar-button" disabled={!!busy} onClick={()=>void act("renew",()=>library.renewLoan(loan.id))}>{spinner("renew")||<RotateCcw size={16}/>} Renew for {lending.loanDays} days</button>}
    {loan?.status==="active"&&!print&&<button className="toolbar-button" disabled={!!busy} onClick={()=>void act("return",async()=>{await library.returnLoan(loan.id);onClose();})}>{spinner("return")||<Undo2 size={16}/>} Return early</button>}
    {(loan?.status==="ready"||loan?.status==="waiting")&&<button className="toolbar-button" disabled={!!busy} onClick={()=>void act("cancel",async()=>{await library.cancelLoan(loan.id);})}>{spinner("cancel")||<X size={16}/>} {loan.status==="ready"?"Cancel request":"Leave waiting list"}</button>}
    {!loan&&<button className="primary-button" disabled={!!busy} onClick={()=>void act("borrow",async()=>{const loans=await library.borrow(book.id);const mine=loans.find(item=>item.bookId===book.id);if(mine?.status==="active"&&!print){onClose();onRead(book);}})}>{spinner("borrow")||(lending.available?<BookOpen size={17}/>:<Clock3 size={17}/>)} {lending.available?(print?"Request a copy":`Borrow for ${lending.loanDays} days`):"Join waiting list"}</button>}
   </div>
  </DialogContent>
 </Dialog>;
}

/** Notices for loans that changed while the employee was away: a book lent from the waiting list, or a copy set aside. */
export function LoanNotices({library,books,onOpen}:{library:EmployeeLibrary;books:BookEntry[];onOpen:(book:BookEntry)=>void}){
 const fresh=library.loans.filter(loan=>!loan.notified&&loan.status!=="waiting");
 if(!fresh.length)return null;
 return <section className="loan-notices" aria-label="Loan updates">{fresh.map(loan=>{const book=books.find(item=>item.id===loan.bookId);if(!book)return null;return <div key={loan.id} className="loan-notice">
  <CalendarClock size={19} aria-hidden="true"/>
  <div><strong>{loan.status==="ready"?`A copy of “${book.title}” is set aside for you`:`“${book.title}” is now on loan to you`}</strong><p>{loan.status==="ready"?`Collect it from ${book.lending?.location||"the library desk"} by ${day(loan.dueAt)}.`:`You can read it until ${day(loan.dueAt)}.`}</p></div>
  {loan.status==="active"&&book.format!=="print"&&<button className="toolbar-button" onClick={()=>{void library.markLoanSeen(loan.id);onOpen(book);}}>Read now</button>}
  <button className="icon-button" aria-label={"Dismiss: "+book.title} onClick={()=>void library.markLoanSeen(loan.id)}><X size={17}/></button>
 </div>;})}</section>;
}
