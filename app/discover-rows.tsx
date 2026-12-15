"use client";
// Rows on the library's home page, as Libby and Kavita show them: the rest of what the employee is reading,
// new arrivals, what colleagues read this month, "because you read" and the best-rated books.
// Every figure is a count across several people; nothing shows what one colleague reads.
import {useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {ChevronLeft,ChevronRight} from "lucide-react";
import type {BookEntry} from "@/lib/catalog";
import type {EmployeeLibrary} from "@/hooks/use-employee-library";
import {ROW_SIZE,newArrivals,topRated} from "@/lib/discovery.mjs";
import {localDate} from "@/lib/reading-activity.mjs";
import {useT} from "./i18n";

/** Whether a sideways row can scroll back or on, for the arrow buttons mouse users need. */
export function useRowEdges(length:number){
 const row=useRef<HTMLDivElement>(null),[edges,setEdges]=useState({start:true,end:true});
 const measure=useCallback(()=>{const element=row.current;if(!element)return;const start=element.scrollLeft<=4,end=element.scrollLeft+element.clientWidth>=element.scrollWidth-4;setEdges(old=>old.start===start&&old.end===end?old:{start,end});},[]);
 useEffect(()=>{const element=row.current;if(!element)return;measure();if(typeof ResizeObserver==="undefined")return;const observer=new ResizeObserver(measure);observer.observe(element);return()=>observer.disconnect();},[measure,length]);
 const move=(direction:number)=>{const element=row.current;if(!element)return;const still=typeof window!=="undefined"&&window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;element.scrollBy({left:direction*element.clientWidth*0.8,behavior:still?"auto":"smooth"});};
 return {row,edges,measure,move};
}

type RowProps={id:string;title:ReactNode;note?:ReactNode;books:BookEntry[];cover:(book:BookEntry)=>ReactNode;onPick:(book:BookEntry)=>void;caption?:(book:BookEntry)=>ReactNode};

/** A row of covers that scrolls sideways. */
export function BookRow({id,title,note,books,cover,onPick,caption}:RowProps){
 const {row,edges,measure,move}=useRowEdges(books.length);
 if(!books.length)return null;
 return <section className={"staff-picks book-row"+(edges.start?"":" can-go-back")+(edges.end?"":" can-go-on")} aria-labelledby={id+"-title"}>
  <div className="book-row-heading"><h2 id={id+"-title"}>{title}</h2>{note&&<p>{note}</p>}</div>
  <div className="book-row-frame">
   <button className="collection-scroll is-back" tabIndex={-1} aria-hidden="true" hidden={edges.start} onClick={()=>move(-1)}><ChevronLeft size={18}/></button>
   <div className="staff-picks-row" ref={row} onScroll={measure}>{books.map(book=><button key={book.id} className="staff-pick" aria-label={`${book.title}, ${book.author}`} onClick={()=>onPick(book)}>{cover(book)}<span className="staff-pick-title">{book.title}</span><small>{caption?caption(book):book.author}</small></button>)}</div>
   <button className="collection-scroll is-on" tabIndex={-1} aria-hidden="true" hidden={edges.end} onClick={()=>move(1)}><ChevronRight size={18}/></button>
  </div>
 </section>;
}

type Props={library:EmployeeLibrary;books:BookEntry[];byId:Map<string,BookEntry>;cover:(book:BookEntry)=>ReactNode;onPick:(book:BookEntry)=>void;skip?:string};

export function DiscoverRows({library,books,byId,cover,onPick,skip}:Props){
 const {t,tn}=useT(),records=library.records,today=localDate();
 const pick=(ids:string[])=>ids.map(id=>byId.get(id)).filter((book):book is BookEntry=>!!book&&!book.personal);
 // Everything else the employee is reading; the first book already has the "Pick up where you left off" panel.
 const reading=useMemo(()=>books.filter(book=>records[book.id]?.started&&!records[book.id].completed&&book.id!==skip).sort((a,b)=>(records[b.id].lastReadAt||"").localeCompare(records[a.id].lastReadAt||"")).slice(0,ROW_SIZE),[books,records,skip]);
 const fresh=useMemo(()=>newArrivals(books,today),[books,today]);
 const rated=useMemo(()=>topRated(books),[books]);
 const popular=library.discovery?.popular||[],readers=new Map(popular.map(item=>[item.id,item.readers]));
 const popularBooks=pick(popular.map(item=>item.id));
 // "Because you read": books colleagues also read, or, until enough people have, more by the same author or in the same collection.
 const because=useMemo(()=>{
  const found=library.discovery?.because;
  if(found){const basis=byId.get(found.basis),list=found.ids.map(id=>byId.get(id)).filter((book):book is BookEntry=>!!book);if(basis&&list.length)return {basis,books:list};}
  const last=books.filter(book=>!book.personal&&records[book.id]?.started).sort((a,b)=>(records[b.id].lastReadAt||"").localeCompare(records[a.id].lastReadAt||""))[0];
  if(!last)return null;
  const unread=books.filter(book=>book.id!==last.id&&!book.personal&&!records[book.id]?.started);
  const list=[...unread.filter(book=>book.author===last.author),...unread.filter(book=>book.author!==last.author&&(book.category||"General")===(last.category||"General"))].slice(0,ROW_SIZE);
  return list.length?{basis:last,books:list}:null;
 },[library.discovery,byId,books,records]);
 return <>
  <BookRow id="row-reading" title={t("Also reading")} books={reading} cover={cover} onPick={onPick}/>
  <BookRow id="row-new" title={t("New arrivals")} note={t("Added in the last two months")} books={fresh} cover={cover} onPick={onPick}/>
  <BookRow id="row-popular" title={t("Popular this month")} note={t("What colleagues are reading")} books={popularBooks} cover={cover} onPick={onPick} caption={book=>tn(readers.get(book.id)||0,"{count} reader","{count} readers")}/>
  {because&&<BookRow id="row-because" title={t("Because you read “{title}”",{title:because.basis.title})} books={because.books} cover={cover} onPick={onPick}/>}
  <BookRow id="row-rated" title={t("Top rated")} note={t("Rated highly by at least three colleagues")} books={rated} cover={cover} onPick={onPick} caption={book=>book.rating?`★ ${book.rating.average.toFixed(1)} · ${book.author}`:book.author}/>
 </>;
}
