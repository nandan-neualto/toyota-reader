"use client";
// The library desk for administrators: loans and requests, lending at the desk, and which books are lent.
import {Fragment,useCallback,useEffect,useMemo,useState} from "react";
import {BookPlus,LoaderCircle,PackageCheck,PackageOpen,RefreshCw,Search,Settings2,X} from "lucide-react";
import {api} from "@/lib/employee-library";
import type {BookEntry} from "@/lib/catalog";

import {useT} from "./i18n";
import {msg} from "@/lib/i18n.mjs";
type Title={bookId:string;title:string;author:string;format:string;active:boolean;kind:"digital"|"print";copies:number;loanDays:number;location:string;licence:string;onLoan:number;ready:number;waiting:number;overdue:number};
type DeskLoan={id:string;bookId:string;title:string;kind:"digital"|"print";status:"waiting"|"ready"|"active";createdAt:string;startedAt?:string;dueAt?:string;renewals:number;employee:string;overdue:boolean};
type Rules={loans:number;holds:number;renewals:number;pickupDays:number};
type Overview={titles:Title[];loans:DeskLoan[];limits:Rules};
const ruleFields:{key:keyof Rules;label:string;hint:string;min:number;max:number}[]=[
 {key:"loans",label:msg("Loans per employee"),hint:msg("Books borrowed or set aside at once"),min:1,max:50},
 {key:"holds",label:msg("Waiting lists per employee"),hint:msg("Places in line at once"),min:1,max:50},
 {key:"renewals",label:msg("Renewals per loan"),hint:msg("Only when nobody is waiting"),min:0,max:10},
 {key:"pickupDays",label:msg("Days to collect"),hint:msg("A printed copy is kept this long"),min:1,max:14},
];
type Policy={copies:string;loanDays:string;location:string;licence:string};
const message=(error:unknown)=>error instanceof Error?error.message:"Something went wrong. Try again.";
const languages:Record<string,string>={en:"English",ja:"Japanese",kn:"Kannada",hi:"Hindi"};

function PolicyFields({value,onChange,print}:{value:Policy;onChange:(value:Policy)=>void;print:boolean}){
 const {t}=useT();
 return <div className="lending-fields">
  <label>{t("Copies")}<input type="number" min={1} max={500} value={value.copies} onChange={event=>onChange({...value,copies:event.target.value})}/></label>
  <label>{t("Loan period (days)")}<input type="number" min={1} max={90} value={value.loanDays} onChange={event=>onChange({...value,loanDays:event.target.value})}/></label>
  {print&&<label className="lending-wide">{t("Where the copies are kept")}<input maxLength={120} value={value.location} placeholder={t("For example: Plant library, shelf B3")} onChange={event=>onChange({...value,location:event.target.value})}/></label>}
  <label className="lending-wide">{t("Licence or source")}<textarea rows={2} maxLength={500} value={value.licence} placeholder={t("For example: 3-user e-book licence from the publisher, bought March 2026, invoice 1234")} onChange={event=>onChange({...value,licence:event.target.value})}/></label>
 </div>;
}

export function LendingPanel({books,onChanged}:{books:BookEntry[];onChanged:()=>void}){
 const {t,tn,date}=useT();
 const [data,setData]=useState<Overview|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState("");
 const [filter,setFilter]=useState("action"),[query,setQuery]=useState("");
 const [editing,setEditing]=useState(""),[policy,setPolicy]=useState<Policy>({copies:"1",loanDays:"14",location:"",licence:""});
 const [pick,setPick]=useState(""),[pickQuery,setPickQuery]=useState("");
 const [printBook,setPrintBook]=useState({title:"",author:"",category:"",language:"en",description:""});
 const [deskBook,setDeskBook]=useState(""),[deskEmployee,setDeskEmployee]=useState("");
 // Lending rules being edited; null shows the saved rules.
 const [rules,setRules]=useState<Record<keyof Rules,string>|null>(null);
 const load=useCallback(async()=>{setLoading(true);setError("");try{setData(await api<Overview>("/api/admin/lending"));}catch(cause){setError(message(cause));}finally{setLoading(false);}},[]);
 useEffect(()=>{const start=setTimeout(()=>void load(),0);return()=>clearTimeout(start);},[load]);
 async function run(name:string,path:string,init:RequestInit,success:string){
  setBusy(name);setError("");setNotice("");
  try{setData(await api<Overview>(path,init));setNotice(success);onChanged();return true;}catch(cause){setError(message(cause));return false;}finally{setBusy("");}
 }
 const body=(value:object)=>JSON.stringify(value);
 const policyBody=()=>({copies:Number(policy.copies),loanDays:Number(policy.loanDays),location:policy.location,licence:policy.licence});
 const startEdit=(key:string,title?:Title)=>{setEditing(key);setError("");setNotice("");setPolicy(title?{copies:String(title.copies),loanDays:String(title.loanDays),location:title.location,licence:title.licence}:{copies:"1",loanDays:key==="new-print"?"21":"14",location:"",licence:""});setPick("");setPickQuery("");};
 const eligible=useMemo(()=>{const needle=pickQuery.trim().toLocaleLowerCase();return books.filter(book=>!book.builtIn&&book.format!=="print"&&!book.lending&&book.active!==false&&(!needle||`${book.title} ${book.author}`.toLocaleLowerCase().includes(needle))).slice(0,8);},[books,pickQuery]);
 const totals=useMemo(()=>(data?.titles||[]).reduce((sum,title)=>({onLoan:sum.onLoan+title.onLoan,ready:sum.ready+title.ready,waiting:sum.waiting+title.waiting,overdue:sum.overdue+title.overdue}),{onLoan:0,ready:0,waiting:0,overdue:0}),[data]);
 const loans=useMemo(()=>{const needle=query.trim().toLocaleLowerCase();return (data?.loans||[]).filter(loan=>(filter==="all"||filter==="action"&&(loan.status==="ready"||loan.overdue||loan.status==="active"&&loan.kind==="print")||filter==="ready"&&loan.status==="ready"||filter==="active"&&loan.status==="active"||filter==="overdue"&&loan.overdue||filter==="waiting"&&loan.status==="waiting")&&(!needle||`${loan.title} ${loan.employee}`.toLocaleLowerCase().includes(needle)));},[data,filter,query]);
 const day=(iso?:string)=>iso?date(iso):"";
 const status=(loan:DeskLoan)=>loan.status==="ready"?t("Set aside until {date}",{date:day(loan.dueAt)}):loan.status==="waiting"?t("Waiting since {date}",{date:day(loan.createdAt)}):loan.overdue?t("Overdue since {date}",{date:day(loan.dueAt)}):t("On loan until {date}",{date:day(loan.dueAt)});
 if(!data)return loading?<div className="manager-loading" role="status"><LoaderCircle className="reader-spinner"/> {t("Loading lending…")}</div>:<p className="library-alert" role="alert">{t(error)||t("Lending could not be loaded.")} <button className="link-button" onClick={()=>void load()}>{t("Try again")}</button></p>;
 return <div className="cms-panel lending-admin">
  <div className="cms-heading"><div><h3>{t("Lending")}</h3><p>{t("Books with a limited number of copies: licensed e-books and printed copies.")}</p></div><button className="icon-button" aria-label={t("Refresh lending")} disabled={loading} onClick={()=>void load()}><RefreshCw size={16}/></button></div>
  {error&&<p className="library-alert" role="alert">{t(error)}</p>}{notice&&<p className="shelf-notice" role="status">{t(notice)}</p>}
  <div className="cms-stats lending-stats">
   <div><strong>{totals.onLoan}</strong><span>{t("On loan")}</span></div>
   <div><strong>{totals.ready}</strong><span>{t("To collect")}<small>{t("set aside at the desk")}</small></span></div>
   <div><strong>{totals.waiting}</strong><span>{t("Waiting")}</span></div>
   <div className={totals.overdue?"is-alert":""}><strong>{totals.overdue}</strong><span>{t("Overdue")}</span></div>
  </div>

  <section className="cms-section">
   <div className="cms-heading"><h4>{t("Loans and requests")}</h4>
    <div className="cms-heading-tools"><label className="cms-search"><Search size={16}/><span className="sr-only">{t("Search loans")}</span><input value={query} placeholder={t("Book or employee")} onChange={event=>setQuery(event.target.value)}/></label>
     <select aria-label={t("Show loans")} value={filter} onChange={event=>setFilter(event.target.value)}><option value="action">{t("Needs the desk")}</option><option value="ready">{t("To collect")}</option><option value="active">{t("On loan")}</option><option value="overdue">{t("Overdue")}</option><option value="waiting">{t("Waiting")}</option><option value="all">{t("All open")}</option></select></div></div>
   {loans.length?<div className="manager-table-wrap"><table className="cms-table"><thead><tr><th>{t("Book")}</th><th>{t("Employee")}</th><th>{t("Status")}</th><th><span className="sr-only">{t("Action")}</span></th></tr></thead><tbody>{loans.map(loan=><tr key={loan.id} className={loan.overdue?"is-overdue":""}>
    <td><strong>{loan.title}</strong><small>{loan.kind==="print"?t("Printed"):t("E-book")}{loan.renewals?` · renewed ${loan.renewals}×`:""}</small></td><td>{loan.employee}</td><td>{status(loan)}</td>
    <td className="lending-row-action">{loan.status==="ready"?<button className="toolbar-button" disabled={!!busy} onClick={()=>void run("out-"+loan.id,`/api/admin/loans/${loan.id}/checkout`,{method:"POST",body:"{}"},t("“{title}” checked out to {employee}.",{title:loan.title,employee:loan.employee}))}>{busy==="out-"+loan.id?<LoaderCircle size={16} className="reader-spinner"/>:<PackageOpen size={16}/>} {t("Check out")}</button>
     :loan.status==="active"&&loan.kind==="print"?<button className="toolbar-button" disabled={!!busy} onClick={()=>void run("in-"+loan.id,`/api/admin/loans/${loan.id}/checkin`,{method:"POST",body:"{}"},t("“{title}” checked in.",{title:loan.title}))}>{busy==="in-"+loan.id?<LoaderCircle size={16} className="reader-spinner"/>:<PackageCheck size={16}/>} {t("Check in")}</button>
     :loan.status==="active"?<small>{t("Returns itself")}</small>:null}</td>
   </tr>)}</tbody></table></div>:<p className="cms-empty">{filter==="action"?t("Nothing needs the desk right now."):t("No loans match.")}</p>}
   {data.titles.length>0&&<form className="lending-desk" onSubmit={event=>{event.preventDefault();void run("desk","/api/admin/lending/desk",{method:"POST",body:body({bookId:deskBook,employeeId:deskEmployee})},t("Lent at the desk.")).then(done=>{if(done)setDeskEmployee("");});}}>
    <strong>{t("Lend at the desk")}</strong>
    <label><span className="sr-only">{t("Book to lend")}</span><select required value={deskBook} onChange={event=>setDeskBook(event.target.value)}><option value="">{t("Choose a book…")}</option>{data.titles.filter(title=>title.active).map(title=><option key={title.bookId} value={title.bookId}>{title.title}{title.kind==="print"?" (printed)":""}</option>)}</select></label>
    <label><span className="sr-only">{t("Employee ID")}</span><input required maxLength={40} value={deskEmployee} placeholder={t("Employee ID")} onChange={event=>setDeskEmployee(event.target.value)}/></label>
    <button className="primary-button" disabled={!!busy||!deskBook||!deskEmployee.trim()}>{busy==="desk"?<LoaderCircle size={16} className="reader-spinner"/>:<PackageOpen size={16}/>} {t("Lend")}</button>
   </form>}
  </section>

  <section className="cms-section">
   <div className="cms-heading"><div><h4>{t("Lending rules")}</h4><p>{t("These apply to every employee. Changes count from the next loan, request or renewal.")}</p></div></div>
   <form className="lending-rules" onSubmit={event=>{event.preventDefault();if(!rules)return;void run("rules","/api/admin/lending-rules",{method:"PUT",body:body(Object.fromEntries(Object.entries(rules).map(([key,value])=>[key,Number(value)])))},t("Lending rules saved.")).then(done=>{if(done)setRules(null);});}}>
    {ruleFields.map(field=><label key={field.key}>{t(field.label)}<input type="number" required min={field.min} max={field.max} value={rules?rules[field.key]:String(data.limits?.[field.key]??"")} onChange={event=>setRules({...(rules||Object.fromEntries(ruleFields.map(item=>[item.key,String(data.limits?.[item.key]??"")])) as Record<keyof Rules,string>),[field.key]:event.target.value})}/><small>{t(field.hint)}</small></label>)}
    <button className="primary-button" disabled={!!busy||!rules}>{busy==="rules"&&<LoaderCircle size={16} className="reader-spinner"/>} {t("Save rules")}</button>
   </form>
  </section>

  <section className="cms-section">
   <div className="cms-heading"><div><h4>{t("Lendable books")}</h4><p>{t("Only lend books Toyota is allowed to lend: copies it owns, or e-books licensed for lending. Record the licence with each one.")}</p></div>
    <div className="cms-heading-tools"><button className="toolbar-button" disabled={!!busy} onClick={()=>startEdit("new-digital")}><Settings2 size={16}/> {t("Lend an uploaded book")}</button><button className="toolbar-button" disabled={!!busy} onClick={()=>startEdit("new-print")}><BookPlus size={16}/> {t("Add a printed book")}</button></div></div>
   {editing==="new-digital"&&<form className="cms-card" onSubmit={event=>{event.preventDefault();void run("save","/api/admin/lending/"+pick,{method:"PUT",body:body(policyBody())},t("The book is now lent.")).then(done=>{if(done)setEditing("");});}}>
    <div className="cms-card-top"><strong>{t("Lend an uploaded book")}</strong><button type="button" className="icon-button" aria-label={t("Close")} onClick={()=>setEditing("")}><X size={16}/></button></div>
    {pick?<div className="cms-linked"><span>{t("Lending")} <strong>{books.find(book=>book.id===pick)?.title}</strong></span><button type="button" className="link-button" onClick={()=>setPick("")}>{t("Change")}</button></div>
     :<div className="cms-picker"><label className="cms-search"><Search size={16}/><span className="sr-only">{t("Find an uploaded book")}</span><input value={pickQuery} placeholder={t("Find an uploaded book by title or author")} onChange={event=>setPickQuery(event.target.value)}/></label>
      <ul className="cms-picker-results" aria-label={t("Uploaded books")}>{eligible.length?eligible.map(book=><li key={book.id}><button type="button" onClick={()=>setPick(book.id)}><span className="cms-thumb">{book.format.toUpperCase()}</span><span><strong>{book.title}</strong><small>{book.author}</small></span></button></li>):<li className="cms-empty">{t("No uploaded books match. Built-in public-domain books are free to read and cannot be lent.")}</li>}</ul></div>}
    <PolicyFields value={policy} onChange={setPolicy} print={false}/>
    <div className="lending-actions"><button className="primary-button" disabled={!!busy||!pick}>{busy==="save"&&<LoaderCircle size={16} className="reader-spinner"/>} {t("Start lending")}</button></div>
   </form>}
   {editing==="new-print"&&<form className="cms-card" onSubmit={event=>{event.preventDefault();void run("save","/api/admin/lending/print",{method:"POST",body:body({...printBook,...policyBody()})},`“${printBook.title}” added.`).then(done=>{if(done){setEditing("");setPrintBook({title:"",author:"",category:"",language:"en",description:""});}});}}>
    <div className="cms-card-top"><strong>{t("Add a printed book")}</strong><button type="button" className="icon-button" aria-label={t("Close")} onClick={()=>setEditing("")}><X size={16}/></button></div>
    <div className="lending-fields">
     <label className="lending-wide">{t("Title")}<input required maxLength={200} value={printBook.title} onChange={event=>setPrintBook({...printBook,title:event.target.value})}/></label>
     <label>{t("Author")}<input required maxLength={200} value={printBook.author} onChange={event=>setPrintBook({...printBook,author:event.target.value})}/></label>
     <label>{t("Collection")}<input maxLength={80} value={printBook.category} placeholder={t("General")} onChange={event=>setPrintBook({...printBook,category:event.target.value})}/></label>
     <label>{t("Language")}<select value={printBook.language} onChange={event=>setPrintBook({...printBook,language:event.target.value})}>{Object.entries(languages).map(([code,name])=><option key={code} value={code}>{name}</option>)}</select></label>
     <label className="lending-wide">{t("Description")}<textarea rows={2} maxLength={3000} value={printBook.description} onChange={event=>setPrintBook({...printBook,description:event.target.value})}/></label>
    </div>
    <PolicyFields value={policy} onChange={setPolicy} print/>
    <div className="lending-actions"><button className="primary-button" disabled={!!busy}>{busy==="save"&&<LoaderCircle size={16} className="reader-spinner"/>} {t("Add printed book")}</button></div>
   </form>}
   {data.titles.length?<div className="manager-table-wrap"><table className="cms-table"><thead><tr><th>{t("Book")}</th><th>{t("Copies")}</th><th>{t("Now")}</th><th>{t("Loans")}</th><th><span className="sr-only">{t("Edit")}</span></th></tr></thead><tbody>{data.titles.map(title=><Fragment key={title.bookId}><tr className={title.active?"":"is-archived"}>
    <td><strong>{title.title}</strong><small>{title.kind==="print"?t("Printed")+" · "+title.location:t("Licensed e-book")}{title.active?"":" · "+t("archived")}</small>{title.licence&&<small className="lending-licence">{title.licence}</small>}</td>
    <td>{title.copies}</td><td>{t("{count} on loan",{count:title.onLoan})}{title.ready?" · "+t("{count} to collect",{count:title.ready}):""}{title.waiting?" · "+t("{count} waiting",{count:title.waiting}):""}{title.overdue?<strong className="lending-overdue"> · {t("{count} overdue",{count:title.overdue})}</strong>:null}</td><td>{tn(title.loanDays,"{count} day","{count} days")}</td>
    <td><button className="toolbar-button" disabled={!!busy} onClick={()=>editing===title.bookId?setEditing(""):startEdit(title.bookId,title)}>{editing===title.bookId?t("Close"):t("Edit")}</button></td>
   </tr>{editing===title.bookId&&<tr className="lending-edit-row"><td colSpan={5}><form onSubmit={event=>{event.preventDefault();void run("save","/api/admin/lending/"+title.bookId,{method:"PUT",body:body(policyBody())},t("Lending details saved.")).then(done=>{if(done)setEditing("");});}}>
    <PolicyFields value={policy} onChange={setPolicy} print={title.kind==="print"}/>
    <div className="lending-actions"><button className="primary-button" disabled={!!busy}>{busy==="save"&&<LoaderCircle size={16} className="reader-spinner"/>} {t("Save")}</button>
     {title.kind==="digital"&&<button type="button" className="toolbar-button" disabled={!!busy} onClick={()=>{if(window.confirm(t("Stop lending “{title}”? Current loans end and everyone can read it freely.",{title:title.title})))void run("stop","/api/admin/lending/"+title.bookId,{method:"DELETE"},t("Lending stopped. The book is free to read.")).then(done=>{if(done)setEditing("");});}}>{t("Stop lending")}</button>}</div>
   </form></td></tr>}</Fragment>)}</tbody></table></div>:<p className="cms-empty">{t("No books are lent yet. Every book is free to read.")}</p>}
  </section>
 </div>;
}
