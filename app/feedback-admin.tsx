"use client";
// Feedback for administrators: books employees suggested, searches that found nothing, and reviews to moderate.
import {useCallback,useEffect,useMemo,useState} from "react";
import {Eye,EyeOff,ExternalLink,LoaderCircle,Lightbulb,RefreshCw,Search,SearchX,Star,Users,X} from "lucide-react";
import {useT} from "./i18n";
import {api} from "@/lib/employee-library";
import type {BookEntry} from "@/lib/catalog";
import {SUGGESTION_LABELS,SUGGESTION_STATUSES,type Suggestion,type SuggestionStatus} from "@/lib/feedback.mjs";

type AdminSuggestion=Suggestion&{employee:string;askers:number;bookTitle?:string};
type AdminReview={bookId:string;userId:string;title:string;employee:string;rating:number;review:string;hidden:boolean;updatedAt:string};
type Draft={status:SuggestionStatus;response:string;bookId:string};
type Miss={query:string;count:number;lastAt:string};
const day=(iso:string)=>new Date(iso).toLocaleDateString(undefined,{day:"numeric",month:"short",year:"numeric"});
const message=(error:unknown)=>error instanceof Error?error.message:"Something went wrong. Try again.";

export function FeedbackPanel({books}:{books:BookEntry[]}){
 const {t,tn,date}=useT();
 const [suggestions,setSuggestions]=useState<AdminSuggestion[]|null>(null),[reviews,setReviews]=useState<AdminReview[]|null>(null),[searches,setSearches]=useState<Miss[]>([]);
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [show,setShow]=useState("open"),[reviewFilter,setReviewFilter]=useState("all"),[query,setQuery]=useState("");
 const [editing,setEditing]=useState(""),[draft,setDraft]=useState<Draft>({status:"new",response:"",bookId:""}),[bookQuery,setBookQuery]=useState("");
 const load=useCallback(async()=>{setLoading(true);setError("");try{const [made,written,missed]=await Promise.all([api<{suggestions:AdminSuggestion[]}>("/api/admin/suggestions"),api<{reviews:AdminReview[]}>("/api/admin/reviews"),api<{searches:Miss[]}>("/api/admin/search-misses").catch(()=>({searches:[]}))]);setSuggestions(made.suggestions);setReviews(written.reviews);setSearches(missed.searches);}catch(cause){setError(message(cause));}finally{setLoading(false);}},[]);
 useEffect(()=>{const start=setTimeout(()=>void load(),0);return()=>clearTimeout(start);},[load]);
 const needle=query.trim().toLocaleLowerCase();
 const shownSuggestions=useMemo(()=>(suggestions||[]).filter(item=>(show==="all"||show==="open"&&(item.status==="new"||item.status==="ordered")||show===item.status)&&(!needle||`${item.title} ${item.author} ${item.employee}`.toLocaleLowerCase().includes(needle))),[suggestions,show,needle]);
 const shownReviews=useMemo(()=>(reviews||[]).filter(item=>(reviewFilter==="all"||reviewFilter==="hidden"&&item.hidden||reviewFilter==="low"&&item.rating<=2)&&(!needle||`${item.title} ${item.employee} ${item.review}`.toLocaleLowerCase().includes(needle))),[reviews,reviewFilter,needle]);
 const counts=useMemo(()=>({waiting:(suggestions||[]).filter(item=>item.status==="new").length,ordered:(suggestions||[]).filter(item=>item.status==="ordered").length,reviews:(reviews||[]).length,hidden:(reviews||[]).filter(item=>item.hidden).length}),[suggestions,reviews]);
 const matches=useMemo(()=>{const text=bookQuery.trim().toLocaleLowerCase();return text?books.filter(book=>`${book.title} ${book.author}`.toLocaleLowerCase().includes(text)).slice(0,6):[];},[books,bookQuery]);
 function startEdit(item:AdminSuggestion){setEditing(item.id);setDraft({status:item.status,response:item.response,bookId:item.bookId||""});setBookQuery("");setError("");setNotice("");}
 async function saveSuggestion(item:AdminSuggestion){
  setBusy(item.id);setError("");setNotice("");
  try{const result=await api<{suggestions:AdminSuggestion[]}>("/api/admin/suggestions/"+item.id,{method:"PUT",body:JSON.stringify({...draft,bookId:draft.bookId||null})});setSuggestions(result.suggestions);setEditing("");setNotice(t("Answer saved. {name} will see it on their shelf.",{name:item.employee.split(" (")[0]}));}
  catch(cause){setError(message(cause));}finally{setBusy("");}
 }
 // A search that found nothing becomes a suggestion to buy, or is dismissed.
 async function suggestSearch(item:Miss){
  setBusy("search:"+item.query);setError("");setNotice("");
  try{const result=await api<{searches:Miss[];suggestions:AdminSuggestion[]}>("/api/admin/search-misses/suggest",{method:"POST",body:JSON.stringify({query:item.query})});setSearches(result.searches);setSuggestions(result.suggestions);setShow("open");setNotice(t("“{query}” is now in the suggestions, waiting for an answer.",{query:item.query}));}
  catch(cause){setError(t(message(cause)));}finally{setBusy("");}
 }
 async function dismissSearch(item:Miss){
  setBusy("search:"+item.query);setError("");setNotice("");
  try{setSearches((await api<{searches:Miss[]}>("/api/admin/search-misses/dismiss",{method:"POST",body:JSON.stringify({query:item.query})})).searches);}
  catch(cause){setError(t(message(cause)));}finally{setBusy("");}
 }
 async function toggleReview(item:AdminReview){
  setBusy(item.bookId+item.userId);setError("");setNotice("");
  try{const result=await api<{reviews:AdminReview[]}>(`/api/admin/reviews/${item.bookId}/${item.userId}`,{method:"PUT",body:JSON.stringify({hidden:!item.hidden})});setReviews(result.reviews);setNotice(item.hidden?t("The review is visible again."):t("The review is hidden. Its author can still see it."));}
  catch(cause){setError(message(cause));}finally{setBusy("");}
 }
 if(!suggestions||!reviews)return loading?<div className="manager-loading" role="status"><LoaderCircle className="reader-spinner"/> {t("Loading feedback…")}</div>:<p className="library-alert" role="alert">{t(error)||t("Feedback could not be loaded.")} <button className="link-button" onClick={()=>void load()}>{t("Try again")}</button></p>;
 const linked=draft.bookId?books.find(book=>book.id===draft.bookId):undefined;
 return <div className="cms-panel feedback-admin">
  <div className="cms-heading"><div><h3>{t("Feedback")}</h3><p>{t("Books employees would like the library to get, and the reviews they write.")}</p></div>
   <div className="cms-heading-tools"><label className="cms-search"><Search size={16}/><span className="sr-only">{t("Search feedback")}</span><input value={query} placeholder={t("Title, employee or text")} onChange={event=>setQuery(event.target.value)}/></label><button className="icon-button" aria-label={t("Refresh feedback")} disabled={loading} onClick={()=>void load()}><RefreshCw size={16}/></button></div></div>
  {error&&<p className="library-alert" role="alert">{t(error)}</p>}{notice&&<p className="shelf-notice" role="status">{t(notice)}</p>}
  <div className="cms-stats lending-stats">
   <div className={counts.waiting?"is-alert":""}><strong>{counts.waiting}</strong><span>{t("New suggestions")}</span></div>
   <div><strong>{counts.ordered}</strong><span>{t("Being bought")}</span></div>
   <div><strong>{counts.reviews}</strong><span>{t("Written reviews")}</span></div>
   <div><strong>{counts.hidden}</strong><span>{t("Hidden reviews")}</span></div>
   <div><strong>{searches.length}</strong><span>{t("Searches with no result")}</span></div>
  </div>

  <section className="cms-section">
   <div className="cms-heading"><div><h4>{t("Suggestions")}</h4><p>{t("Answer each one. The employee sees your status and reply on their shelf. Buy only books Toyota may lend, and record the licence when you add them.")}</p></div>
    <div className="cms-heading-tools"><select aria-label={t("Show suggestions")} value={show} onChange={event=>setShow(event.target.value)}><option value="open">{t("Waiting or being bought")}</option>{SUGGESTION_STATUSES.map(status=><option key={status} value={status}>{SUGGESTION_LABELS[status]}</option>)}<option value="all">{t("All")}</option></select></div></div>
   {shownSuggestions.length?<ul className="feedback-list">{shownSuggestions.map(item=><li key={item.id}>
    <div className="feedback-item-top">
     <div><strong>{item.title}</strong>{item.author&&<small>{item.author}</small>}<small>{item.employee} · {day(item.createdAt)}</small></div>
     <div className="feedback-item-meta">{item.askers>1&&<span className="feedback-askers"><Users size={14}/> {item.askers} asked</span>}<span className={"suggest-status is-"+item.status}>{SUGGESTION_LABELS[item.status]}</span><button className="toolbar-button" disabled={!!busy} onClick={()=>editing===item.id?setEditing(""):startEdit(item)}>{editing===item.id?t("Close"):t("Answer")}</button></div>
    </div>
    {item.reason&&<p className="feedback-reason">“{item.reason}”</p>}
    {item.link&&<a className="feedback-link" href={item.link} target="_blank" rel="noopener noreferrer"><ExternalLink size={13}/> {item.link}</a>}
    {item.response&&editing!==item.id&&<p className="suggest-response">{t("Your reply: {reply}",{reply:item.response})}{item.bookTitle?" · "+t("Linked to “{title}”",{title:item.bookTitle}):""}</p>}
    {editing===item.id&&<form className="feedback-answer" onSubmit={event=>{event.preventDefault();void saveSuggestion(item);}}>
     <label>{t("Status")}<select value={draft.status} onChange={event=>setDraft({...draft,status:event.target.value as SuggestionStatus})}>{SUGGESTION_STATUSES.map(status=><option key={status} value={status}>{SUGGESTION_LABELS[status]}</option>)}</select></label>
     <label className="feedback-wide"><span>{t("Reply to the employee")} <small>(optional)</small></span><textarea rows={2} maxLength={1000} value={draft.response} placeholder={t("For example: Ordered two printed copies. They should arrive next month.")} onChange={event=>setDraft({...draft,response:event.target.value})}/></label>
     <div className="feedback-wide">{linked?<div className="cms-linked"><span>{t("Linked to")} <strong>{linked.title}</strong></span><button type="button" className="link-button" onClick={()=>setDraft({...draft,bookId:""})}>{t("Remove link")}</button></div>
      :<div className="cms-picker"><label className="cms-search"><Search size={16}/><span className="sr-only">{t("Link the book in the library")}</span><input value={bookQuery} placeholder={t("Once it’s in the library, link the book so the employee can open it")} onChange={event=>setBookQuery(event.target.value)}/></label>
       {matches.length>0&&<ul className="cms-picker-results">{matches.map(book=><li key={book.id}><button type="button" onClick={()=>{setDraft({...draft,bookId:book.id,status:draft.status==="new"||draft.status==="ordered"?"added":draft.status});setBookQuery("");}}><span><strong>{book.title}</strong><small>{book.author}</small></span></button></li>)}</ul>}</div>}</div>
     <div className="feedback-wide"><button className="primary-button" disabled={!!busy}>{busy===item.id&&<LoaderCircle size={16} className="reader-spinner"/>} {t("Save answer")}</button></div>
    </form>}
   </li>)}</ul>:<p className="cms-empty">{show==="open"?t("No suggestions are waiting."):t("No suggestions match.")}</p>}
  </section>

  <section className="cms-section" aria-labelledby="search-misses-title">
   <div className="cms-heading"><div><h4 id="search-misses-title">{t("Searches that found nothing")}</h4><p>{t("What employees searched for in the last 90 days without finding a book, most frequent first. Who searched is never recorded.")}</p></div></div>
   {searches.length?<ul className="feedback-list search-misses">{searches.map(item=><li key={item.query}>
    <div className="feedback-item-top">
     <div><strong><SearchX size={15} aria-hidden="true"/> {item.query}</strong><small>{tn(item.count,"Searched once","Searched {count} times")} · {t("last on {date}",{date:date(item.lastAt,{day:"numeric",month:"short",year:"numeric"})})}</small></div>
     <div className="feedback-item-meta">
      <button className="toolbar-button" disabled={!!busy} onClick={()=>void suggestSearch(item)}>{busy==="search:"+item.query?<LoaderCircle size={15} className="reader-spinner"/>:<Lightbulb size={15}/>} {t("Suggest buying")}</button>
      <button className="toolbar-button" disabled={!!busy} aria-label={t("Dismiss search: {query}",{query:item.query})} onClick={()=>void dismissSearch(item)}><X size={15}/> {t("Dismiss")}</button>
     </div>
    </div>
   </li>)}</ul>:<p className="cms-empty">{t("No searches have come up empty in the last 90 days.")}</p>}
  </section>

  <section className="cms-section">
   <div className="cms-heading"><div><h4>{t("Reviews")}</h4><p>Colleagues see the reviewer’s first name and last initial. Hide a review that breaks company policy; its rating stops counting, and its author still sees it.</p></div>
    <div className="cms-heading-tools"><select aria-label={t("Show reviews")} value={reviewFilter} onChange={event=>setReviewFilter(event.target.value)}><option value="all">{t("All written reviews")}</option><option value="low">{t("1 or 2 stars")}</option><option value="hidden">{t("Hidden")}</option></select></div></div>
   {shownReviews.length?<ul className="feedback-list">{shownReviews.map(item=><li key={item.bookId+item.userId} className={item.hidden?"is-hidden":""}>
    <div className="feedback-item-top">
     <div><strong>{item.title}</strong><small>{item.employee} · {day(item.updatedAt)}</small></div>
     <div className="feedback-item-meta"><span className="feedback-stars" aria-label={t("{rating} out of 5 stars",{rating:item.rating})}>{Array.from({length:item.rating},(_,index)=><Star key={index} size={13} fill="currentColor"/>)}</span>{item.hidden&&<span className="suggest-status is-declined">{t("Hidden")}</span>}
      <button className="toolbar-button" disabled={!!busy} onClick={()=>void toggleReview(item)}>{busy===item.bookId+item.userId?<LoaderCircle size={15} className="reader-spinner"/>:item.hidden?<Eye size={15}/>:<EyeOff size={15}/>} {item.hidden?t("Show"):t("Hide")}</button></div>
    </div>
    <p className="feedback-reason">{item.review}</p>
   </li>)}</ul>:<p className="cms-empty">{reviewFilter==="all"?t("No written reviews yet."):t("No reviews match.")}</p>}
  </section>
 </div>;
}
