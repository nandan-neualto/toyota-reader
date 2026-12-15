"use client";
// A book's own page, as library apps have: what it is, how far the employee has read, colleagues' ratings and reviews,
// and more books by the same author or from the same collection.
import {useEffect,useMemo,useState,type ReactNode} from "react";
import {BookOpen,BookmarkCheck,BookmarkPlus,EyeOff,Heart,ListPlus,LoaderCircle,Send,Share2,Star,Trash2} from "lucide-react";
import {AddToList} from "./book-lists";
import {FollowButtons,RecommendPanel} from "./notices";
import {Dialog,DialogContent,DialogTitle,DialogDescription} from "@/components/ui/dialog";
import {api} from "@/lib/employee-library";
import type {BookEntry} from "@/lib/catalog";
import type {BookReviews} from "@/lib/feedback.mjs";
import {getReadingProgress,formatProgress} from "@/lib/reading-progress.mjs";
import {timeLeft} from "@/lib/reading-stats.mjs";
import {useDuration} from "./reading-stats";
import type {EmployeeLibrary} from "@/hooks/use-employee-library";
import {lendingLine} from "./lending-dialog";
import {nextInSeries,seriesBooks} from "@/lib/book-metadata.mjs";
import {useT} from "./i18n";
import {msg} from "@/lib/i18n.mjs";

const formats={pdf:msg("PDF"),epub:msg("E-book"),print:msg("Printed book")};

/** Five stars, filled to the nearest half. */
export function Stars({value,size=14}:{value:number;size?:number}){
 const rounded=Math.round(value*2)/2;
 return <span className="stars" role="img" aria-label={`Rated ${value.toLocaleString(undefined,{maximumFractionDigits:1})} out of 5`}>{[1,2,3,4,5].map(star=><span key={star} className={"star"+(rounded>=star?" is-full":rounded>=star-.5?" is-half":"")} aria-hidden="true"><Star size={size}/>{rounded===star-.5&&<span className="star-fill"><Star size={size}/></span>}</span>)}</span>;
}

/** The card line for a rated book. */
export function RatingLine({book}:{book:BookEntry}){
 if(!book.rating?.count)return null;
 return <p className="card-rating"><Stars value={book.rating.average}/><span>{book.rating.average.toFixed(1)}</span><small>({book.rating.count})</small></p>;
}

function StarInput({value,onChange,disabled}:{value:number;onChange:(value:number)=>void;disabled:boolean}){
 const {t}=useT();
 const [hover,setHover]=useState(0),shown=hover||value;
 return <div className="star-input" role="radiogroup" aria-label={t("Your rating")} onMouseLeave={()=>setHover(0)}>
  {[1,2,3,4,5].map(star=><button key={star} type="button" role="radio" aria-checked={value===star} aria-label={`${star} ${star===1?"star":"stars"}`} disabled={disabled} className={shown>=star?"is-full":""} onMouseEnter={()=>setHover(star)} onClick={()=>onChange(star)}><Star size={26}/></button>)}
 </div>;
}

type Props={book:BookEntry;books:BookEntry[];library:EmployeeLibrary;cover:(book:BookEntry,size:"large"|"small")=>ReactNode;onRead:(book:BookEntry)=>void;onSelect:(book:BookEntry)=>void;onShare:(book:BookEntry)=>void;onTag?:(tag:string)=>void;onClose:()=>void};

export function BookDetails({book,books,library,cover,onRead,onSelect,onShare,onTag,onClose}:Props){
 const translator=useT(),{t,tn,number,date,locale}=translator;
 const languageName=(code:string)=>{try{return new Intl.DisplayNames([locale],{type:"language"}).of(code)||code;}catch{return code;}};
 const signedIn=!!library.user,record=library.records[book.id],loan=library.loans.find(item=>item.bookId===book.id);
 const progress=getReadingProgress(record,book.format,book.pages).percent,duration=useDuration();
 const secondsLeft=book.format==="print"?null:timeLeft(record,book.format,library.records,book.pages||0);
 const [reviews,setReviews]=useState<BookReviews|null>(null),[loading,setLoading]=useState(false),[rating,setRating]=useState(0),[text,setText]=useState("");
 const [saving,setSaving]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState(""),[listing,setListing]=useState(false),[recommending,setRecommending]=useState(false);
 const onLists=library.lists.filter(list=>list.bookIds.includes(book.id)).length;
 // Reviews are for signed-in employees; each book's are loaded when its page opens.
 useEffect(()=>{
  if(!signedIn)return;
  let cancelled=false;
  const start=setTimeout(()=>{setLoading(true);setError("");setNotice("");api<BookReviews>(`/api/books/${book.id}/reviews`).then(result=>{if(cancelled)return;setReviews(result);setRating(result.mine?.rating||0);setText(result.mine?.review||"");}).catch(()=>{if(!cancelled)setError("Reviews could not be loaded. Try again later.");}).finally(()=>{if(!cancelled)setLoading(false);});},0);
  return()=>{cancelled=true;clearTimeout(start);};
 },[book.id,signedIn]);
 const byAuthor=useMemo(()=>book.author?books.filter(item=>item.id!==book.id&&item.author===book.author).slice(0,10):[],[books,book]);
 // Series, as Kavita and Calibre show them: "Book 2 of Foundation", with the next book one tap away.
 const inSeries=useMemo(()=>book.series?seriesBooks(books,book):[],[books,book]),next=useMemo(()=>book.series?nextInSeries(books,book):null,[books,book]);
 const seriesIds=new Set(inSeries.map(item=>item.id));
 const sameCollection=useMemo(()=>books.filter(item=>item.id!==book.id&&(item.category||"General")===(book.category||"General")&&item.author!==book.author).slice(0,10),[books,book]);
 const summary=reviews?.summary||book.rating;
 async function save(event:React.FormEvent){
  event.preventDefault();if(!rating)return;setSaving("save");setError("");setNotice("");
  try{const result=await api<BookReviews>(`/api/books/${book.id}/review`,{method:"PUT",body:JSON.stringify({rating,review:text})});setReviews(result);setNotice(result.mine?.hidden?"Saved. An administrator has hidden your review, so only you can see it.":"Thank you. Your rating is saved.");void library.refresh().catch(()=>{});void library.refreshMyReviews();}
  catch(cause){setError(cause instanceof Error?cause.message:"Your rating could not be saved. Try again.");}finally{setSaving("");}
 }
 async function remove(){
  setSaving("remove");setError("");setNotice("");
  try{const result=await api<BookReviews>(`/api/books/${book.id}/review`,{method:"DELETE"});setReviews(result);setRating(0);setText("");setNotice("Your rating is removed.");void library.refresh().catch(()=>{});void library.refreshMyReviews();}
  catch(cause){setError(cause instanceof Error?cause.message:"Your rating could not be removed. Try again.");}finally{setSaving("");}
 }
 const change=(update:Partial<EmployeeLibrary["records"][string]>)=>{library.update(book.id,update);void library.flush();};
 const action=book.lending?(loan?.status==="active"&&book.format!=="print"?t("Read now"):loan?t("See your loan"):book.lending.available?(book.format==="print"?t("Request a copy"):t("Borrow")):t("Join waiting list")):record?.started&&!record.completed?t("Continue reading"):t("Read");
 const related=(title:string,list:BookEntry[])=>list.length>0&&<section className="details-related" aria-label={title}><h3>{title}</h3><div className="details-related-row">{list.map(item=><button key={item.id} type="button" onClick={()=>onSelect(item)} aria-label={`${item.title}, ${item.author}`}>{cover(item,"small")}<span>{item.title}</span></button>)}</div></section>;
 return <Dialog open onOpenChange={open=>{if(!open&&!saving)onClose();}}>
  <DialogContent className="book-details">
   <div className="details-top">
    <div className="details-cover">{cover(book,"large")}</div>
    <div className="details-heading">
     <DialogTitle>{book.title}</DialogTitle>
     <DialogDescription>{book.author}</DialogDescription>
     {book.series&&<p className="details-series">{book.seriesIndex!==undefined?t("Book {number} of {series}",{number:number(book.seriesIndex),series:book.series}):t("Part of {series}",{series:book.series})}{next&&<> · <button className="link-button" onClick={()=>onSelect(next)}>{t("Next in series: {title}",{title:next.title})}</button></>}</p>}
     {summary?.count?<p className="details-rating"><Stars value={summary.average} size={16}/><strong>{summary.average.toFixed(1)}</strong><span>{summary.count} {summary.count===1?"rating":"ratings"}</span></p>:<p className="details-rating is-empty">{t("No ratings yet")}</p>}
     <ul className="details-facts">
      <li>{t(book.category||"General")}</li><li>{t(formats[book.format])}</li><li>{languageName(book.language)}</li>{book.pages?<li>{book.pages} pages</li>:null}{book.builtIn?<li>{t("Public domain")}</li>:null}
     </ul>
     {!!book.tags?.length&&<ul className="details-tags" aria-label={t("Tags")}>{book.tags.map(tag=><li key={tag}>{onTag?<button type="button" onClick={()=>onTag(tag)} aria-label={t("Show books tagged {tag}",{tag})}>{tag}</button>:<span>{tag}</span>}</li>)}</ul>}
     {book.lending&&<p className="details-lending">{lendingLine(book,loan,translator)}</p>}
     {record?.completed?<p className="details-progress">{t("Completed")}</p>:record?.started?<div className="details-progress"><div className="book-progress"><span style={{width:`${Math.max(0,Math.min(100,progress))}%`}}/></div><small>{t(formatProgress(progress))} read{secondsLeft!==null&&secondsLeft>=60?" · "+t("About {time} left",{time:duration(secondsLeft)}):""}</small></div>:null}
     <div className="details-actions">
      <button className="primary-button" onClick={()=>{onClose();onRead(book);}}><BookOpen size={17}/> {action}</button>
      {signedIn&&!book.personal&&<>
       <button className={"toolbar-button"+(record?.favorite?" is-on":"")} aria-pressed={!!record?.favorite} onClick={()=>change({favorite:!record?.favorite})}><Heart size={16} fill={record?.favorite?"currentColor":"none"}/> {record?.favorite?t("Favorite"):t("Add to favorites")}</button>
       <button className={"toolbar-button"+(record?.readLater?" is-on":"")} aria-pressed={!!record?.readLater} onClick={()=>change({readLater:!record?.readLater})}>{record?.readLater?<BookmarkCheck size={16}/>:<BookmarkPlus size={16}/>} {record?.readLater?t("Saved for later"):t("Read later")}</button>
      </>}
      {signedIn&&!book.personal&&<button className={"toolbar-button"+(onLists?" is-on":"")} aria-expanded={listing} onClick={()=>{setListing(open=>!open);setRecommending(false);}}><ListPlus size={16}/> {onLists?tn(onLists,"On {count} list","On {count} lists"):t("Add to list")}</button>}
      {signedIn&&!book.personal&&book.active!==false&&<button className="toolbar-button" aria-expanded={recommending} onClick={()=>{setRecommending(open=>!open);setListing(false);}}><Send size={16}/> {t("Recommend")}</button>}
      {!book.personal&&<button className="toolbar-button" onClick={()=>onShare(book)}><Share2 size={16}/> {t("Share")}</button>}
     </div>
     {listing&&<AddToList book={book} library={library} onClose={()=>setListing(false)}/>}
     {recommending&&<RecommendPanel book={book} library={library} onClose={()=>setRecommending(false)}/>}
    </div>
   </div>
   {book.description&&<p className="details-description">{book.description}</p>}
   {signedIn&&!book.personal&&<FollowButtons book={book} library={library}/>}
   <section className="details-reviews" aria-labelledby="details-reviews-title">
    <h3 id="details-reviews-title">{t("Ratings and reviews")}</h3>
    {!signedIn?<p className="details-muted">{t("Sign in to rate this book and read what colleagues think of it.")}</p>:<>
     <form className="review-form" onSubmit={save}>
      <span className="review-form-label">{reviews?.mine?t("Your rating"):t("Rate this book")}</span>
      <StarInput value={rating} onChange={setRating} disabled={!!saving}/>
      <label><span className="sr-only">{t("Your review (optional)")}</span><textarea value={text} maxLength={2000} rows={3} placeholder={t("What did you take from it? Who should read it? (optional)")} onChange={event=>setText(event.target.value)} disabled={!!saving}/></label>
      {reviews?.mine?.hidden&&<p className="details-muted"><EyeOff size={14}/> {t("An administrator has hidden your review. Only you can see it.")}</p>}
      <div className="review-form-actions">
       <button className="primary-button" disabled={!rating||!!saving}>{saving==="save"&&<LoaderCircle size={16} className="reader-spinner"/>} {reviews?.mine?t("Update"):t("Save rating")}</button>
       {reviews?.mine&&<button type="button" className="toolbar-button" disabled={!!saving} onClick={()=>void remove()}>{saving==="remove"?<LoaderCircle size={16} className="reader-spinner"/>:<Trash2 size={16}/>} {t("Remove")}</button>}
      </div>
      {error&&<p className="library-alert" role="alert">{t(error)}</p>}{notice&&<p className="shelf-notice" role="status">{t(notice)}</p>}
     </form>
     {loading?<p className="details-muted" role="status"><LoaderCircle size={15} className="reader-spinner"/> {t("Loading reviews…")}</p>
      :reviews?.reviews.length?<ul className="review-list">{reviews.reviews.map(item=><li key={item.name+item.updatedAt} className={item.hidden?"is-hidden":""}><div><strong>{item.mine?t("You"):item.name}</strong><Stars value={item.rating}/><small>{date(item.updatedAt)}</small></div><p>{item.review}</p></li>)}</ul>
      :<p className="details-muted">{t("No written reviews yet. Be the first to share what you thought.")}</p>}
    </>}
   </section>
   {book.series&&related(t("In the {series} series",{series:book.series}),inSeries.filter(item=>item.id!==book.id))}
   {related(`More by ${book.author}`,byAuthor.filter(item=>!seriesIds.has(item.id)))}
   {related(t("More in {name}",{name:t(book.category||"General")}),sameCollection)}
  </DialogContent>
 </Dialog>;
}
