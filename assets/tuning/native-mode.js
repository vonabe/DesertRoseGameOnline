/* Direct Jolt wheel physics. Sport mode preserves the arcade helpers for comparison. */
(() => {
 let enabled=true;try{const v=localStorage.getItem('jolt-native-mode');if(v!==null)enabled=v==='1'}catch(e){}
 const b=document.createElement('button');b.type='button';b.id='jolt-native-mode';b.style='position:fixed;left:13px;top:375px;width:234px;padding:8px 10px;background:#182c3d;color:#d9f6fc;border:1px solid #6f9fa9;border-radius:4px;z-index:5;font:600 12px system-ui;cursor:pointer;text-align:left';
 const update=()=>{b.textContent=enabled?'Физика · Jolt · лёгкая стабилизация':'Физика · Спорт (с помощниками)';b.setAttribute('aria-pressed',String(enabled));b.title=enabled?'Силы шин и двигателя, ABS и антизанос через тормоза; защита крена':'Аркадный режим с помощниками заноса и управления';};update();
 b.addEventListener('click',()=>{enabled=!enabled;try{localStorage.setItem('jolt-native-mode',enabled?'1':'0')}catch(e){}update();b.blur();document.querySelector('#canvas')?.focus();});document.body.append(b);
 window.JoltNative={enabled:()=>enabled};
})();
