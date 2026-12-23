/* Measures a card away from the page, so the screen stays smooth. */
importScripts('engine.js','grade.js');
onmessage=e=>{const{id,front,back,ref}=e.data;try{postMessage({id,F:Grader.side(front.im,front.quad,ref),B:back?Grader.side(back.im,back.quad,null):null})}catch(x){postMessage({id,err:String(x?.message||x)})}};
