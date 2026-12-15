/** Moves the reading ruler, a band over the text that follows the pointer so the eye keeps its line. */
export function moveRuler(band:HTMLElement|null,area:HTMLElement|null,y:number){
 if(!band||!area)return;const box=area.getBoundingClientRect();
 band.style.left=box.left+"px";band.style.width=box.width+"px";band.style.top=(y-band.offsetHeight/2)+"px";
}
