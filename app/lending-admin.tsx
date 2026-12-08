"use client";
// The library desk for administrators: loans and requests, lending at the desk, and which books are lent.
import {Fragment,useCallback,useEffect,useMemo,useState} from "react";
import {BookPlus,LoaderCircle,PackageCheck,PackageOpen,RefreshCw,Search,Settings2,X} from "lucide-react";
import {api} from "@/lib/employee-library";
import type {BookEntry} from "@/lib/catalog";

type Title={bookId:string;title:string;author:string;format:string;active:boolean;kind:"digital"|"print";copies:number;loanDays:number;location:string;licence:string;onLoan:number;ready:number;waiting:number;overdue:number};
type DeskLoan={id:string;bookId:string;title:string;kind:"digital"|"print";status:"waiting"|"ready"|"active";createdAt:string;startedAt?:string;dueAt?:string;renewals:number;employee:string;overdue:boolean};
type Overview={titles:Title[];loans:DeskLoan[]};
type Policy={copies:string;loanDays:string;location:string;licence:string};
const day=(iso?:string)=>iso?new Date(iso).toLocaleDateString(undefined,{day:"numeric",month:"short",year:"numeric"}):"";
const message=(error:unknown)=>error instanceof Error?error.message:"Something went wrong. Try again.";
const languages:Record<string,string>={en:"English",ja:"Japanese",kn:"Kannada",hi:"Hindi"};

function PolicyFields({value,onChange,print}:{value:Policy;onChange:(value:Policy)=>void;print:boolean}){
 return <div className="lending-fields">
  <label>Copies<input type="number" min={1} max={500} value={value.copies} onChange={event=>onChange({...value,copies:event.target.value})}/></label>
  <label>Loan period (days)<input type="number" min={1} max={90} value={value.loanDays} onChange={event=>onChange({...value,loanDays:event.target.value})}/></label>
  {print&&<label className="lending-wide">Where the copies are kept<input maxLength={120} value={value.location} placeholder="For example: Plant library, shelf B3" onChange={event=>onChange({...value,location:event.target.value})}/></label>}
  <label className="lending-wide">Licence or source<textarea rows={2} maxLength={500} value={value.licence} placeholder="For example: 3-user e-book licence from the publisher, bought March 2026, invoice 1234" onChange={event=>onChange({...value,licence:event.target.value})}/></label>
 </div>;
}

export function LendingPanel({books,onChanged}:{books:BookEntry[];onChanged:()=>void}){
 const [data,setData]=useState<Overview|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState("");
 const [filter,setFilter]=useState("action"),[query,setQuery]=useState("");
 const [editing,setEditing]=useState(""),[policy,setPolicy]=useState<Policy>({copies:"1",loanDays:"14",location:"",licence:""});
 const [pick,setPick]=useState(""),[pickQuery,setPickQuery]=useState("");
 const [printBook,setPrintBook]=useState({title:"",author:"",category:"",language:"en",description:""});
 const [deskBook,setDeskBook]=useState(""),[deskEmployee,setDeskEmployee]=useState("");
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
 const status=(loan:DeskLoan)=>loan.status==="ready"?`Set aside until ${day(loan.dueAt)}`:loan.status==="waiting"?`Waiting since ${day(loan.createdAt)}`:loan.overdue?`Overdue since ${day(loan.dueAt)}`:`On loan until ${day(loan.dueAt)}`;
 if(!data)return loading?<div className="manager-loading" role="status"><LoaderCircle className="reader-spinner"/> Loading lending…</div>:<p className="library-alert" role="alert">{error||"Lending could not be loaded."} <button className="link-button" onClick={()=>void load()}>Try again</button></p>;
 return <div className="cms-panel lending-admin">
  <div className="cms-heading"><div><h3>Lending</h3><p>Books with a limited number of copies: licensed e-books and printed copies.</p></div><button className="icon-button" aria-label="Refresh lending" disabled={loading} onClick={()=>void load()}><RefreshCw size={16}/></button></div>
  {error&&<p className="library-alert" role="alert">{error}</p>}{notice&&<p className="shelf-notice" role="status">{notice}</p>}
  <div className="cms-stats lending-stats">
   <div><strong>{totals.onLoan}</strong><span>On loan</span></div>
   <div><strong>{totals.ready}</strong><span>To collect<small>set aside at the desk</small></span></div>
   <div><strong>{totals.waiting}</strong><span>Waiting</span></div>
   <div className={totals.overdue?"is-alert":""}><strong>{totals.overdue}</strong><span>Overdue</span></div>
  </div>

  <section className="cms-section">
   <div className="cms-heading"><h4>Loans and requests</h4>
    <div className="cms-heading-tools"><label className="cms-search"><Search size={16}/><span className="sr-only">Search loans</span><input value={query} placeholder="Book or employee" onChange={event=>setQuery(event.target.value)}/></label>
     <select aria-label="Show loans" value={filter} onChange={event=>setFilter(event.target.value)}><option value="action">Needs the desk</option><option value="ready">To collect</option><option value="active">On loan</option><option value="overdue">Overdue</option><option value="waiting">Waiting</option><option value="all">All open</option></select></div></div>
   {loans.length?<div className="manager-table-wrap"><table className="cms-table"><thead><tr><th>Book</th><th>Employee</th><th>Status</th><th><span className="sr-only">Action</span></th></tr></thead><tbody>{loans.map(loan=><tr key={loan.id} className={loan.overdue?"is-overdue":""}>
    <td><strong>{loan.title}</strong><small>{loan.kind==="print"?"Printed":"E-book"}{loan.renewals?` · renewed ${loan.renewals}×`:""}</small></td><td>{loan.employee}</td><td>{status(loan)}</td>
    <td className="lending-row-action">{loan.status==="ready"?<button className="toolbar-button" disabled={!!busy} onClick={()=>void run("out-"+loan.id,`/api/admin/loans/${loan.id}/checkout`,{method:"POST",body:"{}"},`“${loan.title}” checked out to ${loan.employee}.`)}>{busy==="out-"+loan.id?<LoaderCircle size={16} className="reader-spinner"/>:<PackageOpen size={16}/>} Check out</button>
     :loan.status==="active"&&loan.kind==="print"?<button className="toolbar-button" disabled={!!busy} onClick={()=>void run("in-"+loan.id,`/api/admin/loans/${loan.id}/checkin`,{method:"POST",body:"{}"},`“${loan.title}” checked in.`)}>{busy==="in-"+loan.id?<LoaderCircle size={16} className="reader-spinner"/>:<PackageCheck size={16}/>} Check in</button>
     :loan.status==="active"?<small>Returns itself</small>:null}</td>
   </tr>)}</tbody></table></div>:<p className="cms-empty">{filter==="action"?"Nothing needs the desk right now.":"No loans match."}</p>}
   {data.titles.length>0&&<form className="lending-desk" onSubmit={event=>{event.preventDefault();void run("desk","/api/admin/lending/desk",{method:"POST",body:body({bookId:deskBook,employeeId:deskEmployee})},"Lent at the desk.").then(done=>{if(done)setDeskEmployee("");});}}>
    <strong>Lend at the desk</strong>
    <label><span className="sr-only">Book to lend</span><select required value={deskBook} onChange={event=>setDeskBook(event.target.value)}><option value="">Choose a book…</option>{data.titles.filter(title=>title.active).map(title=><option key={title.bookId} value={title.bookId}>{title.title}{title.kind==="print"?" (printed)":""}</option>)}</select></label>
    <label><span className="sr-only">Employee ID</span><input required maxLength={40} value={deskEmployee} placeholder="Employee ID" onChange={event=>setDeskEmployee(event.target.value)}/></label>
    <button className="primary-button" disabled={!!busy||!deskBook||!deskEmployee.trim()}>{busy==="desk"?<LoaderCircle size={16} className="reader-spinner"/>:<PackageOpen size={16}/>} Lend</button>
   </form>}
  </section>

  <section className="cms-section">
   <div className="cms-heading"><div><h4>Lendable books</h4><p>Only lend books Toyota is allowed to lend: copies it owns, or e-books licensed for lending. Record the licence with each one.</p></div>
    <div className="cms-heading-tools"><button className="toolbar-button" disabled={!!busy} onClick={()=>startEdit("new-digital")}><Settings2 size={16}/> Lend an uploaded book</button><button className="toolbar-button" disabled={!!busy} onClick={()=>startEdit("new-print")}><BookPlus size={16}/> Add a printed book</button></div></div>
   {editing==="new-digital"&&<form className="cms-card" onSubmit={event=>{event.preventDefault();void run("save","/api/admin/lending/"+pick,{method:"PUT",body:body(policyBody())},"The book is now lent.").then(done=>{if(done)setEditing("");});}}>
    <div className="cms-card-top"><strong>Lend an uploaded book</strong><button type="button" className="icon-button" aria-label="Close" onClick={()=>setEditing("")}><X size={16}/></button></div>
    {pick?<div className="cms-linked"><span>Lending <strong>{books.find(book=>book.id===pick)?.title}</strong></span><button type="button" className="link-button" onClick={()=>setPick("")}>Change</button></div>
     :<div className="cms-picker"><label className="cms-search"><Search size={16}/><span className="sr-only">Find an uploaded book</span><input value={pickQuery} placeholder="Find an uploaded book by title or author" onChange={event=>setPickQuery(event.target.value)}/></label>
      <ul className="cms-picker-results" aria-label="Uploaded books">{eligible.length?eligible.map(book=><li key={book.id}><button type="button" onClick={()=>setPick(book.id)}><span className="cms-thumb">{book.format.toUpperCase()}</span><span><strong>{book.title}</strong><small>{book.author}</small></span></button></li>):<li className="cms-empty">No uploaded books match. Built-in public-domain books are free to read and cannot be lent.</li>}</ul></div>}
    <PolicyFields value={policy} onChange={setPolicy} print={false}/>
    <div className="lending-actions"><button className="primary-button" disabled={!!busy||!pick}>{busy==="save"&&<LoaderCircle size={16} className="reader-spinner"/>} Start lending</button></div>
   </form>}
   {editing==="new-print"&&<form className="cms-card" onSubmit={event=>{event.preventDefault();void run("save","/api/admin/lending/print",{method:"POST",body:body({...printBook,...policyBody()})},`“${printBook.title}” added.`).then(done=>{if(done){setEditing("");setPrintBook({title:"",author:"",category:"",language:"en",description:""});}});}}>
    <div className="cms-card-top"><strong>Add a printed book</strong><button type="button" className="icon-button" aria-label="Close" onClick={()=>setEditing("")}><X size={16}/></button></div>
    <div className="lending-fields">
     <label className="lending-wide">Title<input required maxLength={200} value={printBook.title} onChange={event=>setPrintBook({...printBook,title:event.target.value})}/></label>
     <label>Author<input required maxLength={200} value={printBook.author} onChange={event=>setPrintBook({...printBook,author:event.target.value})}/></label>
     <label>Collection<input maxLength={80} value={printBook.category} placeholder="General" onChange={event=>setPrintBook({...printBook,category:event.target.value})}/></label>
     <label>Language<select value={printBook.language} onChange={event=>setPrintBook({...printBook,language:event.target.value})}>{Object.entries(languages).map(([code,name])=><option key={code} value={code}>{name}</option>)}</select></label>
     <label className="lending-wide">Description<textarea rows={2} maxLength={3000} value={printBook.description} onChange={event=>setPrintBook({...printBook,description:event.target.value})}/></label>
    </div>
    <PolicyFields value={policy} onChange={setPolicy} print/>
    <div className="lending-actions"><button className="primary-button" disabled={!!busy}>{busy==="save"&&<LoaderCircle size={16} className="reader-spinner"/>} Add printed book</button></div>
   </form>}
   {data.titles.length?<div className="manager-table-wrap"><table className="cms-table"><thead><tr><th>Book</th><th>Copies</th><th>Now</th><th>Loans</th><th><span className="sr-only">Edit</span></th></tr></thead><tbody>{data.titles.map(title=><Fragment key={title.bookId}><tr className={title.active?"":"is-archived"}>
    <td><strong>{title.title}</strong><small>{title.kind==="print"?`Printed · ${title.location}`:"Licensed e-book"}{title.active?"":" · archived"}</small>{title.licence&&<small className="lending-licence">{title.licence}</small>}</td>
    <td>{title.copies}</td><td>{title.onLoan} on loan{title.ready?` · ${title.ready} to collect`:""}{title.waiting?` · ${title.waiting} waiting`:""}{title.overdue?<strong className="lending-overdue"> · {title.overdue} overdue</strong>:null}</td><td>{title.loanDays} days</td>
    <td><button className="toolbar-button" disabled={!!busy} onClick={()=>editing===title.bookId?setEditing(""):startEdit(title.bookId,title)}>{editing===title.bookId?"Close":"Edit"}</button></td>
   </tr>{editing===title.bookId&&<tr className="lending-edit-row"><td colSpan={5}><form onSubmit={event=>{event.preventDefault();void run("save","/api/admin/lending/"+title.bookId,{method:"PUT",body:body(policyBody())},"Lending details saved.").then(done=>{if(done)setEditing("");});}}>
    <PolicyFields value={policy} onChange={setPolicy} print={title.kind==="print"}/>
    <div className="lending-actions"><button className="primary-button" disabled={!!busy}>{busy==="save"&&<LoaderCircle size={16} className="reader-spinner"/>} Save</button>
     {title.kind==="digital"&&<button type="button" className="toolbar-button" disabled={!!busy} onClick={()=>{if(window.confirm(`Stop lending “${title.title}”? Current loans end and everyone can read it freely.`))void run("stop","/api/admin/lending/"+title.bookId,{method:"DELETE"},"Lending stopped. The book is free to read.").then(done=>{if(done)setEditing("");});}}>Stop lending</button>}</div>
   </form></td></tr>}</Fragment>)}</tbody></table></div>:<p className="cms-empty">No books are lent yet. Every book is free to read.</p>}
  </section>
 </div>;
}
