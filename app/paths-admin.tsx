"use client";
// Learning paths for administrators: ordered books for a role or topic, as Kavita reading lists and Koha public lists.
// Reports show how many employees started and finished each path, never who.
import {useCallback,useEffect,useMemo,useState} from "react";
import {BookOpen,LoaderCircle,Pencil,Plus,RefreshCw,Route,Save,Trash2} from "lucide-react";
import {api} from "@/lib/employee-library";
import type {BookEntry} from "@/lib/catalog";
import {LIST_LIMITS,type BookList} from "@/lib/lists.mjs";
import {BookPicker,MoveButtons,move} from "./library-cms";
import {useT} from "./i18n";

type Draft={id:string|null;title:string;description:string;bookIds:string[];published:boolean;featured:boolean};
const blank:Draft={id:null,title:"",description:"",bookIds:[],published:false,featured:false};

export function PathsPanel({books,onChanged}:{books:BookEntry[];onChanged?:()=>void}){
 const {t,tn,date}=useT();
 const [paths,setPaths]=useState<BookList[]|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [draft,setDraft]=useState<Draft|null>(null);
 const byId=useMemo(()=>new Map(books.map(book=>[book.id,book])),[books]);
 const load=useCallback(async()=>{setLoading(true);setError("");try{setPaths((await api<{paths:BookList[]}>("/api/admin/paths")).paths);}catch(cause){setError(cause instanceof Error?cause.message:"Learning paths could not be loaded.");}finally{setLoading(false);}},[]);
 useEffect(()=>{const start=setTimeout(()=>void load(),0);return()=>clearTimeout(start);},[load]);
 async function save(event:React.FormEvent){
  event.preventDefault();if(!draft)return;setBusy("save");setError("");setNotice("");
  const body=JSON.stringify({title:draft.title,description:draft.description,bookIds:draft.bookIds,published:draft.published,featured:draft.published&&draft.featured});
  try{const result=await api<{paths:BookList[]}>(draft.id?"/api/admin/paths/"+draft.id:"/api/admin/paths",{method:draft.id?"PUT":"POST",body});setPaths(result.paths);onChanged?.();setNotice(draft.featured&&draft.published?t("Saved. Employees are told about a path when it is first featured."):t("Learning path saved."));setDraft(null);}
  catch(cause){setError(t(cause instanceof Error?cause.message:"The path could not be saved. Try again."));}finally{setBusy("");}
 }
 async function remove(path:BookList){
  if(!window.confirm(t("Delete the learning path “{title}”? Employees’ reading records are kept.",{title:path.title})))return;
  setBusy(path.id);setError("");setNotice("");
  try{setPaths((await api<{paths:BookList[]}>("/api/admin/paths/"+path.id,{method:"DELETE"})).paths);onChanged?.();setNotice(t("Learning path deleted."));if(draft?.id===path.id)setDraft(null);}
  catch(cause){setError(t(cause instanceof Error?cause.message:"The path could not be deleted. Try again."));}finally{setBusy("");}
 }
 if(!paths)return loading?<div className="manager-loading" role="status"><LoaderCircle className="reader-spinner"/> {t("Loading learning paths…")}</div>:<p className="library-alert" role="alert">{t(error)||t("Learning paths could not be loaded.")} <button className="toolbar-button" onClick={()=>void load()}>{t("Try again")}</button></p>;
 const state=(path:BookList)=>path.featured?t("Featured on home"):path.published?t("Published"):t("Draft");
 return <div className="cms-panel paths-admin">
  <div className="cms-heading"><div><h3>{t("Learning paths")}</h3><p>{t("Ordered reading for a role, a skill or new joiners. Employees see published paths on the home page and how far they have come. You see totals only.")}</p></div>
   <div className="cms-heading-tools"><button className="toolbar-button" disabled={loading||!!busy} onClick={()=>void load()}><RefreshCw size={16}/> {t("Refresh")}</button>{!draft&&paths.length<LIST_LIMITS.paths&&<button className="primary-button" onClick={()=>{setDraft({...blank});setNotice("");}}><Plus size={16}/> {t("New learning path")}</button>}</div></div>
  {error&&<p className="library-alert" role="alert">{t(error)}</p>}{notice&&<p className="shelf-notice" role="status">{t(notice)}</p>}
  {draft&&<form className="cms-section path-editor" onSubmit={save}>
   <h4>{draft.id?t("Edit learning path"):t("New learning path")}</h4>
   <label className="cms-label">{t("Title")}<input className="cms-input" required maxLength={LIST_LIMITS.title} value={draft.title} placeholder={t("For example: New joiner essentials")} onChange={event=>setDraft({...draft,title:event.target.value})}/></label>
   <label className="cms-label"><span>{t("Description")} <small>{t("(optional)")}</small></span><textarea className="cms-input" rows={2} maxLength={LIST_LIMITS.description} value={draft.description} placeholder={t("Who it is for and what they will learn")} onChange={event=>setDraft({...draft,description:event.target.value})}/></label>
   <div className="cms-label"><span>{t("Books, in reading order")} <small>{t("{count} of 30",{count:draft.bookIds.length})}</small></span>
    {draft.bookIds.length>0&&<ol className="cms-picks">{draft.bookIds.map((id,index)=>{const book=byId.get(id),missing=!book||book.active===false;return <li key={id} className={missing?"is-missing":""}>
     {book?.cover?<img src={book.cover} alt=""/>:<span className="cms-thumb"><BookOpen size={15}/></span>}
     <span><strong>{book?.title||t("Removed book")}</strong><small>{missing?t("Not available to employees. Remove it or restore the book."):book.author}</small></span>
     <MoveButtons label={book?.title||t("removed book")} index={index} count={draft.bookIds.length} disabled={!!busy} onMove={delta=>setDraft({...draft,bookIds:move(draft.bookIds,index,delta)})} onRemove={()=>setDraft({...draft,bookIds:draft.bookIds.filter(other=>other!==id)})}/>
    </li>;})}</ol>}
    {draft.bookIds.length<LIST_LIMITS.pathBooks&&<BookPicker books={books} exclude={draft.bookIds} label={t("Add a book")} onPick={book=>setDraft({...draft,bookIds:[...draft.bookIds,book.id]})}/>}
   </div>
   <label className="checkbox-label"><input type="checkbox" checked={draft.published} onChange={event=>setDraft({...draft,published:event.target.checked,featured:event.target.checked&&draft.featured})}/> {t("Published: employees can see and follow this path")}</label>
   <label className="checkbox-label"><input type="checkbox" checked={draft.featured} disabled={!draft.published} onChange={event=>setDraft({...draft,featured:event.target.checked})}/> {t("Featured first on the home page, and announced in employees’ notices")}</label>
   <div className="cms-actions"><button className="primary-button" disabled={!!busy||!draft.title.trim()}>{busy==="save"?<LoaderCircle size={16} className="reader-spinner"/>:<Save size={16}/>} {t("Save learning path")}</button><button type="button" className="toolbar-button" disabled={!!busy} onClick={()=>setDraft(null)}>{t("Cancel")}</button></div>
  </form>}
  {paths.length?<ul className="feedback-list">{paths.map(path=><li key={path.id}>
   <div className="feedback-item-top">
    <div><strong><Route size={15} aria-hidden="true"/> {path.title}</strong><small>{tn(path.bookIds.length,"{count} book","{count} books")} · {t("changed {date}",{date:date(path.updatedAt,{day:"numeric",month:"short",year:"numeric"})})}</small></div>
    <div className="feedback-item-meta"><span className={"suggest-status is-"+(path.featured?"added":path.published?"ordered":"new")}>{state(path)}</span>
     <button className="toolbar-button" disabled={!!busy} onClick={()=>{setDraft({id:path.id,title:path.title,description:path.description,bookIds:path.bookIds,published:!!path.published,featured:!!path.featured});setNotice("");}}><Pencil size={15}/> {t("Edit")}</button>
     <button className="toolbar-button" disabled={!!busy} aria-label={t("Delete {title}",{title:path.title})} onClick={()=>void remove(path)}>{busy===path.id?<LoaderCircle size={15} className="reader-spinner"/>:<Trash2 size={15}/>}</button></div>
   </div>
   {path.description&&<p className="feedback-reason">{path.description}</p>}
   {path.totals&&<p className="path-totals">{t("{started} started · {finished} finished",{started:path.totals.started,finished:path.totals.finished})}</p>}
  </li>)}</ul>:!draft&&<p className="cms-empty">{t("No learning paths yet. Make one for new joiners, a team or a skill.")}</p>}
 </div>;
}
