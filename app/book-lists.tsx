"use client";
// Employees' own book lists, as Calibre-Web and Goodreads shelves, and the learning paths administrators publish,
// as Kavita reading lists. A list is private until its owner shares it; colleagues then open it by link.
import {useEffect,useState} from "react";
import {ArrowUpRight,BookOpen,Check,CheckCircle2,ListPlus,LoaderCircle,Lock,Pencil,Plus,Route,Share2,Trash2,Users,X} from "lucide-react";
import {Dialog,DialogContent,DialogDescription,DialogTitle} from "@/components/ui/dialog";
import {api} from "@/lib/employee-library";
import type {BookEntry} from "@/lib/catalog";
import type {EmployeeLibrary} from "@/hooks/use-employee-library";
import {LIST_LIMITS,pathProgress,type BookList} from "@/lib/lists.mjs";
import {MoveButtons,move} from "./library-cms";
import {msg} from "@/lib/i18n.mjs";
import {useT} from "./i18n";

const failure=(error:unknown,fallback:string)=>error instanceof Error&&error.message?error.message:fallback;

/** The book page's "Add to list": tick the lists the book belongs on, or start a new one with it. */
export function AddToList({book,library,onClose}:{book:BookEntry;library:EmployeeLibrary;onClose:()=>void}){
 const {t}=useT(),[title,setTitle]=useState(""),[busy,setBusy]=useState(""),[error,setError]=useState("");
 const lists=library.lists,full=lists.length>=LIST_LIMITS.lists;
 async function toggle(list:BookList,add:boolean){setBusy(list.id);setError("");try{await library.toggleListBook(list.id,book.id,add);}catch(cause){setError(t(failure(cause,msg("The list could not be changed. Try again."))));}finally{setBusy("");}}
 async function create(event:React.FormEvent){event.preventDefault();if(!title.trim())return;setBusy("new");setError("");try{await library.createList({title:title.trim(),bookIds:[book.id]});setTitle("");}catch(cause){setError(t(failure(cause,msg("The list could not be made. Try again."))));}finally{setBusy("");}}
 return <section className="add-to-list" aria-labelledby="add-to-list-title">
  <div className="add-to-list-heading"><h3 id="add-to-list-title">{t("Add to a list")}</h3><button type="button" className="icon-button" aria-label={t("Close lists")} onClick={onClose}><X size={16}/></button></div>
  {lists.length>0?<ul>{lists.map(list=>{const on=list.bookIds.includes(book.id);return <li key={list.id}><label className="checkbox-label"><input type="checkbox" checked={on} disabled={!!busy||!on&&list.bookIds.length>=LIST_LIMITS.books} onChange={event=>void toggle(list,event.target.checked)}/> <span>{list.title}</span><small>{list.shared?<Users size={13} aria-label={t("Shared")}/>:<Lock size={13} aria-label={t("Private")}/>} {list.bookIds.length}</small>{busy===list.id&&<LoaderCircle size={14} className="reader-spinner"/>}</label></li>;})}</ul>:<p className="details-muted">{t("Lists are private unless you share them. Make one for a topic, a project or what to read next.")}</p>}
  {full?<p className="details-muted">{t("You have 20 lists, the most you can keep. Delete one in My progress to make another.")}</p>:<form onSubmit={create} className="add-to-list-new"><label><span className="sr-only">{t("New list name")}</span><input value={title} maxLength={LIST_LIMITS.title} placeholder={t("New list name")} onChange={event=>setTitle(event.target.value)} disabled={!!busy}/></label><button className="toolbar-button" disabled={!title.trim()||!!busy}>{busy==="new"?<LoaderCircle size={15} className="reader-spinner"/>:<Plus size={15}/>} {t("Make list")}</button></form>}
  {error&&<p className="library-alert" role="alert">{t(error)}</p>}
 </section>;
}

/** My lists, on its own tab in My progress. */
export function MyLists({library,books,onPick,onShare}:{library:EmployeeLibrary;books:BookEntry[];onPick:(book:BookEntry)=>void;onShare:(list:BookList)=>void}){
 const {t,tn}=useT(),[title,setTitle]=useState(""),[busy,setBusy]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [renaming,setRenaming]=useState(""),[draft,setDraft]=useState(""),[open,setOpen]=useState<BookList|null>(null);
 const lists=library.lists;
 async function run(id:string,action:()=>Promise<unknown>,done:string){setBusy(id);setError("");setNotice("");try{await action();setNotice(done);}catch(cause){setError(t(failure(cause,msg("Something went wrong. Try again."))));}finally{setBusy("");}}
 const save=(list:BookList,change:Partial<BookList>)=>library.updateList(list.id,{title:list.title,description:list.description,bookIds:list.bookIds,shared:!!list.shared,...change});
 return <section className="my-lists" aria-labelledby="my-lists-title">
  <div className="my-lists-heading"><div><h3 id="my-lists-title">{t("My lists")}</h3><p>{t("Up to 20 lists of up to 200 books each. Lists are private unless you share them with colleagues.")}</p></div>
   {lists.length<LIST_LIMITS.lists&&<form className="add-to-list-new" onSubmit={event=>{event.preventDefault();const name=title.trim();if(name)void run("new",async()=>{await library.createList({title:name});setTitle("");},t("List made. Add books to it from any book’s page."));}}><label><span className="sr-only">{t("New list name")}</span><input value={title} maxLength={LIST_LIMITS.title} placeholder={t("New list name")} onChange={event=>setTitle(event.target.value)}/></label><button className="toolbar-button" disabled={!title.trim()||!!busy}><ListPlus size={16}/> {t("Make list")}</button></form>}
  </div>
  {error&&<p className="library-alert" role="alert">{t(error)}</p>}{notice&&<p className="shelf-notice" role="status">{t(notice)}</p>}
  {lists.length?<ul className="my-lists-grid">{lists.map(list=><li key={list.id}>
   {renaming===list.id?<form className="add-to-list-new" onSubmit={event=>{event.preventDefault();const name=draft.trim();if(name)void run(list.id,async()=>{await save(list,{title:name});setRenaming("");},t("List renamed."));}}><label><span className="sr-only">{t("List name")}</span><input value={draft} maxLength={LIST_LIMITS.title} autoFocus onChange={event=>setDraft(event.target.value)}/></label><button className="toolbar-button" disabled={!draft.trim()||!!busy}><Check size={15}/> {t("Save")}</button><button type="button" className="toolbar-button" onClick={()=>setRenaming("")}>{t("Cancel")}</button></form>
    :<button type="button" className="my-list-open" onClick={()=>setOpen(list)}><strong>{list.title}</strong><small>{tn(list.bookIds.length,"{count} book","{count} books")} · {list.shared?t("Shared with colleagues"):t("Private")}</small></button>}
   <div className="my-list-actions">
    <label className="checkbox-label"><input type="checkbox" checked={!!list.shared} disabled={!!busy} onChange={event=>void run(list.id,()=>save(list,{shared:event.target.checked}),event.target.checked?t("Colleagues can now open this list by its link."):t("The list is private again."))}/> {t("Share with colleagues")}</label>
    {list.shared&&<button type="button" className="icon-button" aria-label={t("Share link for {title}",{title:list.title})} title={t("Share link")} onClick={()=>onShare(list)}><Share2 size={16}/></button>}
    <button type="button" className="icon-button" aria-label={t("Rename {title}",{title:list.title})} title={t("Rename")} disabled={!!busy} onClick={()=>{setRenaming(list.id);setDraft(list.title);}}><Pencil size={16}/></button>
    <button type="button" className="icon-button" aria-label={t("Delete {title}",{title:list.title})} title={t("Delete")} disabled={!!busy} onClick={()=>{if(window.confirm(t("Delete the list “{title}”? The books stay in the library.",{title:list.title})))void run(list.id,()=>library.deleteList(list.id),t("List deleted."));}}>{busy===list.id?<LoaderCircle size={16} className="reader-spinner"/>:<Trash2 size={16}/>}</button>
   </div>
  </li>)}</ul>:<div className="reading-history-empty"><ListPlus size={32}/><h3>{t("Gather books into lists.")}</h3><p>{t("Make a list here, or use Add to list on any book’s page.")}</p></div>}
  {open&&<ListView listId={open.id} initial={lists.find(list=>list.id===open.id)||open} library={library} books={books} onPick={onPick} onClose={()=>setOpen(null)} onShare={onShare}/>}
 </section>;
}

type ViewProps={listId:string;initial?:BookList|null;library:EmployeeLibrary;books:BookEntry[];onPick:(book:BookEntry)=>void;onRead?:(book:BookEntry)=>void;onShare?:(list:BookList)=>void;onClose:()=>void};

/** A list or learning path: opened from the home page, My lists or a shared link. */
export function ListView({listId,initial,library,books,onPick,onRead,onShare,onClose}:ViewProps){
 const {t,tn}=useT(),[loaded,setLoaded]=useState<BookList|null>(initial||null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 // Lists of one's own stay current as they change; anything else is fetched when it opens.
 const own=library.lists.find(list=>list.id===listId),list=own?{...own,mine:true}:loaded;
 useEffect(()=>{if(own||initial?.kind==="path")return;let cancelled=false;const start=setTimeout(()=>{api<{list:BookList}>("/api/lists/"+listId).then(result=>{if(!cancelled)setLoaded(result.list);}).catch(cause=>{if(!cancelled)setError(cause?.status===401?t("Sign in to open this list."):t("This list is private or no longer exists."));});},0);return()=>{cancelled=true;clearTimeout(start);};},[listId,own,initial?.kind,t]);
 const byId=new Map(books.map(book=>[book.id,book])),entries=(list?.bookIds||[]).map(id=>byId.get(id)).filter((book):book is BookEntry=>!!book);
 const missing=(list?.bookIds.length||0)-entries.length,path=list?.kind==="path";
 const progress=path&&list?pathProgress(entries.map(book=>book.id),library.records):null,next=progress?.next?byId.get(progress.next):undefined;
 async function reorder(index:number,delta:number){if(!own)return;setBusy(true);try{await library.updateList(own.id,{title:own.title,description:own.description,bookIds:move(own.bookIds,index,delta),shared:!!own.shared});}catch(cause){setError(t(failure(cause,msg("The list could not be changed. Try again."))));}finally{setBusy(false);}}
 async function remove(book:BookEntry){if(!own)return;setBusy(true);try{await library.toggleListBook(own.id,book.id,false);}catch(cause){setError(t(failure(cause,msg("The list could not be changed. Try again."))));}finally{setBusy(false);}}
 const pick=(book:BookEntry,read=false)=>{onClose();(read&&onRead?onRead:onPick)(book);};
 return <Dialog open onOpenChange={value=>{if(!value&&!busy)onClose();}}><DialogContent className="list-view">
  <span className="reading-dashboard-kicker">{path?<><Route size={15}/> {t("Learning path")}</>:list?.mine?<><Lock size={15}/> {list.shared?t("Your list · shared with colleagues"):t("Your list · private")}</>:<><Users size={15}/> {list?.owner?t("Shared by {name}",{name:list.owner}):t("Shared list")}</>}</span>
  <DialogTitle>{list?.title||(error?t("List unavailable"):t("Opening the list…"))}</DialogTitle>
  <DialogDescription>{list?.description||(list?tn(list.bookIds.length,"{count} book","{count} books"):error||"")}</DialogDescription>
  {!list&&!error&&<p className="details-muted" role="status"><LoaderCircle size={15} className="reader-spinner"/> {t("Loading…")}</p>}
  {error&&list&&<p className="library-alert" role="alert">{t(error)}</p>}
  {progress&&<div className="path-progress">
   <div><strong>{progress.done?t("Path complete. Well done."):t("{finished} of {total} finished",{finished:progress.finished,total:progress.total})}</strong><div className="book-progress"><span style={{width:progress.percent+"%"}}/></div></div>
   {next&&<button className="primary-button" onClick={()=>pick(next,true)}><BookOpen size={17}/> {progress.finished?t("Continue with the next book"):t("Start the path")}</button>}
  </div>}
  {list&&(entries.length?<ol className={"list-view-books"+(path?" is-path":"")}>{entries.map((book,index)=>{const record=library.records[book.id];return <li key={book.id}>
   {path&&<span className={"path-step"+(record?.completed?" is-done":"")} aria-hidden="true">{record?.completed?<CheckCircle2 size={18}/>:index+1}</span>}
   <button type="button" className="list-view-book" onClick={()=>pick(book)}>{book.cover?<img src={book.cover} alt="" loading="lazy"/>:<span className="cms-thumb"><BookOpen size={15}/></span>}<span><strong>{book.title}</strong><small>{book.author}{record?.completed?" · "+t("Finished"):record?.started?" · "+t("In progress"):""}</small></span><ArrowUpRight size={16} aria-hidden="true"/></button>
   {own&&<MoveButtons label={book.title} index={index} count={entries.length} disabled={busy||entries.length!==own.bookIds.length} onMove={delta=>void reorder(index,delta)} onRemove={()=>void remove(book)}/>}
  </li>;})}</ol>:<p className="details-muted">{own?t("This list is empty. Use Add to list on any book’s page."):t("None of these books are in the library at the moment.")}</p>)}
  {missing>0&&<p className="details-muted">{tn(missing,"One book on this list is no longer in the library.","{count} books on this list are no longer in the library.")}</p>}
  {list&&onShare&&(path||list.mine&&list.shared)&&<div className="list-view-footer"><button className="toolbar-button" onClick={()=>onShare(list)}><Share2 size={16}/> {t("Share")}</button></div>}
 </DialogContent></Dialog>;
}

/** Learning paths on the home page, with how far the employee has come in each. */
export function PathRow({library,books,onOpen}:{library:EmployeeLibrary;books:BookEntry[];onOpen:(path:BookList)=>void}){
 const {t,tn}=useT(),available=new Set(books.map(book=>book.id));
 if(!library.paths.length)return null;
 return <section className="staff-picks path-row" aria-labelledby="path-row-title">
  <div className="book-row-heading"><h2 id="path-row-title">{t("Learning paths")}</h2><p>{t("Books chosen by the library, in order")}</p></div>
  <div className="path-cards">{library.paths.map(path=>{const ids=path.bookIds.filter(id=>available.has(id)),progress=pathProgress(ids,library.records);return <button key={path.id} className={"path-card"+(path.featured?" is-featured":"")} onClick={()=>onOpen(path)}>
   <Route size={20} aria-hidden="true"/><strong>{path.title}</strong>{path.description&&<span className="path-card-text">{path.description}</span>}
   <small>{progress.done?t("Complete"):progress.finished?t("{finished} of {total} finished",{finished:progress.finished,total:progress.total}):tn(progress.total,"{count} book","{count} books")}</small>
   <span className="book-progress"><span style={{width:progress.percent+"%"}}/></span>
  </button>;})}</div>
 </section>;
}
