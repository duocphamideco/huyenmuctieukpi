/* Huyền • đối chiếu từng lần khai báo, chỉ đọc */
(function(root){
'use strict';
const clean=x=>String(x??'').replace(/[\x00-\x1f<>\[\]`*|]/g,' ').replace(/\s+/g,' ').trim();
const norm=x=>clean(x).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/[^a-z0-9]+/g,' ').trim();
const local=x=>new Date(+x+25200000).toISOString().slice(0,16);
const shift=(d,n)=>new Date(Date.parse(d)+86400000*n).toISOString().slice(0,10);
const fmt=d=>d.split('-').reverse().join('/');
function day(d,m,y){
 const s=[y,String(m).padStart(2,'0'),String(d).padStart(2,'0')].join('-');
 if(!Number.isFinite(Date.parse(s))||shift(s,0)!==s)throw Error('Vui lòng kiểm tra ngày, tháng và năm.');
 return s;
}
function period(q,now=Date.now()){
 const today=local(now).slice(0,10),y=+today.slice(0,4),m=+today.slice(5,7),t=norm(q);
 let a,b,lo=0,hi=1439;
 q=q.replace(/ngày (\d{1,2}) tháng (\d{1,2})(?: năm (\d{4}))?/gi,(_,a,b,c)=>a+'/'+b+(c?'/'+c:''));
 const dates=[...q.matchAll(/\b(\d{1,2})[\/-](\d{1,2})(?:[\/-](\d{4}))?\b/g)];
 if(dates.length>2||/\d{4}-\d\d-\d\d/.test(q))throw Error('Vui lòng ghi ngày theo dạng ngày/tháng/năm.');
 const mo=t.match(/\bthang (\d{1,2})(?: (\d{4}))?\b/);
 if(mo&&dates.length===0&&!/\bngay \d/.test(t)&&!/(tu|den) \d/.test(t)){
 let mm=+mo[1],yy=+(mo[2]||y);a=day(1,mm,yy);b=shift(day(1,mm===12?1:mm+1,yy+(mm===12?1:0)),-1);
 }else if(dates.length){
 const ds=dates.map(r=>day(+r[1],+r[2],r[3]||y));a=ds[0];b=ds[1]||a;
 if(ds.length===2&&a>b&&!dates[0][3]&&!dates[1][3]&&a.slice(5,7)>b.slice(5,7))a=day(+dates[0][1],+dates[0][2],y-1);
 if(ds.length===1&&/^(?:.*? )?(?:từ|tu) (?:ngày )?\d{1,2} (?:đến|den|-) (?:ngày )?\d{1,2}\//i.test(q))a=day(+q.match(/(?:từ|tu) (?:ngày )?(\d{1,2}) /i)[1],dates[0][2],dates[0][3]||y);
 if(ds.length===1&&/\btu (ngay )?\d+[\/-]/i.test(q)&&/den (hom )?nay/.test(t))b=today;
 }else if(/tuan (nay|truoc|vua roi)/.test(t)){
 a=shift(today,-((new Date(today).getUTCDay()+6)%7)-(/tuan nay/.test(t)?0:7));b=shift(a,6);
 }else if(/thang (nay|truoc)/.test(t)){
 a=day(1,m,y);if(t.includes('thang nay'))b=shift(day(1,m===12?1:m+1,y+(m===12?1:0)),-1);else{b=shift(a,-1);a=b.slice(0,8)+'01'}
 }else if(/\b\d+ ngay (qua|gan day)/.test(t)){b=today;a=shift(b,1-Number(t.match(/(\d+) ngay/)[1]))}
 else if(/hom qua|hom nay|hom kia|sang nay|chieu nay|toi nay/.test(t))a=b=shift(today,t.includes('hom qua')?-1:t.includes('hom kia')?-2:0);
 else return null;
 if(a>b)throw Error('Ngày bắt đầu đang sau ngày kết thúc. Vui lòng kiểm tra lại.');
 if(dates.length===1&&/\btu (?:ngay )?\d{1,2} \d{1,2} (?:\d{4} )?den$/.test(t))throw Error('Vui lòng chọn đủ ngày bắt đầu và kết thúc.');
 if(dates.length===1&&/\btu (?:ngay )?\d{1,2} \d{1,2} (?:\d{4} )?den hom nay/.test(t))b=today;
 const times=[...q.toLowerCase().matchAll(/\b(\d{1,2})\s*(?:h|giờ|gio|:)(?:\s*(\d{1,2})(?![\d/]))?(?![a-z])/gu)].map(r=>{if(+r[1]>23||+(r[2]||0)>59)throw Error('Giờ chưa hợp lệ.');return +r[1]*60+ +(r[2]||0)});
 if(times.length){lo=times[0];hi=times[1]??lo;if(times.length===1&&/\bsau /.test(t)){lo++;hi=1439}else if(times.length===1&&/\btruoc \d/.test(t)){lo=0;hi=times[0]-1}}
 else if(/\bsang\b/.test(t)&&!t.includes('sang ten'))hi=719;
 else if(/\bchieu\b/.test(t)&&!t.includes('doi chieu')){lo=720;hi=1079}
 else if(/buoi toi|toi nay/.test(t))lo=1080;
 if(lo>hi)throw Error('Vui lòng kiểm tra khoảng giờ trong ngày.');
 const recorded=/theo (gio|ngay|thoi diem) (nhap|ghi|khai)|da nhap|da khai bao|gio khai bao|gio ghi nhan|nhap bao cao|ghi nhan luc|nop bao cao/.test(t)||lo!==0||hi!==1439;
 return {a,b,lo,hi,recorded};
}
const tests=[
 ['tên sản phẩm đã giới thiệu',/\b(apigen|raskee|nail ?care|cremelas|garcinar|hamifa|fadescar|cepasilk|ciclopirox|paracetamol|uvs (?!khong|va |cho |nhung |khach )\w+|(?:san pham|thuoc|gel|kem|serum|tuyp|dau goi|vien|gioi thieu|chao ban) (?!moi\b|cho\b|khach\b|va\b|da\b|nay\b|cua\b|cong ty|ben\b|sp\b|san pham|thuoc\b|hang\b|tot\b|duoc\b|chua\b|kh\b|cac\b)\w{4,})\b/],
 ['giá hoặc chính sách và điều kiện áp dụng',/(?:gia|ck|chiet khau|uu dai|giam|thuong|khuyen mai|mua|tang|cong no)\D{0,15}\d|khong (?:co |ap dung )?(?:chiet khau|khuyen mai)|chua (?:bao gia|trao doi chinh sach)/],
 ['phản hồi cụ thể của khách và lý do',/\b(?:tu choi vi|gia (?:cao|dat)|con ton|het hang|chua co nhu cau|chua lien lac duoc|khong nghe may|chua phan hoi|yeu cau .{4}|muon .{4}|de nghi .{4}|dong y (?:nhap|lay|dat)|dat \d|hen .{2,} quyet dinh|dang (?:dung|ban) .{3})/],
 ['việc tiếp theo kèm ngày hẹn',/^(?=.*\b(?:goi lai|hen|ghe lai|gui|quay lai|lien he lai|giao hang|gap lai)\b)(?=.*(?:ngay mai|tuan sau|thu [2-7]|\d{1,2} \d{1,2}\b|ngay \d|\d+h)).+|da hoan tat|khong hen lai/]
];
function quality(e){
 const t=norm((e.report||'')+' '+(e.feedback||''));
 return tests.filter(([_,re],i)=>!re.test(t)&&!(i===2&&norm(e.feedback).split(' ').length>=6&&!/^(ok|binh thuong|khach quan tam|hen lai|dang xem)/.test(norm(e.feedback)))).map(x=>x[0]);
}
function flatten(rows){
 const out=[];
 for(const c of rows){
 const seen=new Set(),latest=new Map(),hist=Object.values(c.reportHistory||{}).filter(Boolean);
 for(const h of [...hist,c]){
 const nv=clean(h.salesRep),d=String(h.transactionDate||'').slice(0,10),r=clean(h.report);
 let stamp=h.recordedAt||(h===c&&!hist.length?c.firstReportedAt:null);
 const ms=Number(stamp)||Date.parse(stamp||''),at=ms>1e11&&ms<9e12?local(ms):'';
 if(!nv||(!d&&!at)||(!r&&!d))continue;
 const base=JSON.stringify([nv,d,r]),key=base+at;
 if(h===c&&seen.has(base)){const old=latest.get(base);if(old&&!old.feedback)old.feedback=clean(c.customerFeedback);continue}
 if(seen.has(key))continue;
 seen.add(base);seen.add(key);
 out.push({c,base,nv,d,at,report:r,feedback:clean(h.customerFeedback),name:clean(c.name)||'Chưa ghi tên khách'});latest.set(base,out[out.length-1]);
 }
 }
 return out;
}
const clock=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
function review(rows,q,p,boss){
 const all=flatten(rows),t=' '+norm(q)+' ',group=/tat ca (?:cac )?(?:nhan vien|nv|sale)|toan (?:bo nhan vien|cong ty|nhom)|ca nhom|tung nhan vien|tat ca $/.test(t);
 if(!all.length)return (boss?'Dạ chú, con':'Huyền')+' chưa thấy bản ghi có đủ thông tin về nhân viên và thời gian.';
 const names=[...new Set(all.map(e=>e.nv))];
 const target=' '+norm(q.replace(/^\s*(?:huyền|huyen)(?: ơi| oi)?[,! ]+/i,'').replace(/\bAI\b/g,'')).replace(/\b(?:nhan vien|thoi diem|ban giam doc|chinh sach|ho tro|khach hang|giao dich|bao cao|ngay giao dich|gio nhap|san pham|chung chung|hom nay|hom qua|tuan nay|tuan truoc|thang nay|thang truoc|phan hoi|ca nhom|lam ro|buoi sang|buoi chieu)\b/g,' ').replace(/\s+/g,' ').trim()+' ';
 const matches=names.map(n=>{let s=norm(n).split(' ');while(s.length&&!target.includes(' '+s.join(' ')+' '))s.shift();return [n,s.length]}),best=Math.max(0,...matches.map(v=>v[1]));
 const nvs=matches.filter(v=>v[1]===best&&best).map(v=>v[0]);
 const intro=boss?'Dạ chú, con':'Huyền';
 if(!group&&nvs.length!==1)return intro+(nvs.length?' thấy tên trùng. Mình cần xem ai trong số '+nvs.join(', ')+' ạ?':' cần họ tên nhân viên chính xác, hoặc chọn “tất cả nhân viên” ạ.');

 const scope=group?'Tất cả nhân viên':nvs[0];
 const label=scope+' · '+(p.recorded?'ngày ghi nhận':'ngày giao dịch')+' '+fmt(p.a)+(p.a===p.b?'':' – '+fmt(p.b))+(p.lo||p.hi!==1439?' · '+clock(p.lo)+'–'+clock(p.hi):'')+' (giờ Việt Nam)';
 let missing=0;
 const data=all.filter(e=>{
 if(!group&&e.nv!==scope)return false;
 const d=p.recorded?e.at.slice(0,10):e.d;
 if(!d){missing++;return false}
 return d>=p.a&&d<=p.b&&(!p.recorded||(e.at.slice(11)>=clock(p.lo)&&e.at.slice(11)<=clock(p.hi)));
 }).sort((x,y)=>(p.recorded?y.at:y.d+y.at).localeCompare(p.recorded?x.at:x.d+x.at));
 const list=data.map(e=>({...e,issues:quality(e)})),bad=list.filter(x=>x.issues.length);
 const lines=[label,intro+(list.length?' tìm thấy '+list.length+' lượt của '+new Set(data.map(e=>e.c)).size+' khách. '+bad.length+' lượt cần kiểm tra thêm theo dấu hiệu trong nội dung.':' chưa tìm thấy lượt có đủ mốc thời gian phù hợp.')];
 if(bad.length){
 const top=bad[0],unclear=bad.filter(e=>e.issues.includes(tests[2][0])).length;
 if(unclear)lines.push((boss?'Con đề nghị chú hỏi thêm':'Huyền đề nghị làm rõ')+' phản hồi của khách ở '+unclear+' lượt. Cần biết khách đang cân nhắc điều gì để chọn cách hỗ trợ phù hợp.');
 else if(top.issues.includes(tests[1][0]))lines.push('Với '+top.name+', mình cần đối chiếu mức giá và điều kiện đã chào trước khi cân nhắc hỗ trợ thêm.');
 else if(top.issues.includes(tests[0][0]))lines.push('Với '+top.name+', mình cần xác nhận tên sản phẩm trước khi chọn tài liệu tư vấn.');
 else lines.push('Mình nên chốt ngày liên hệ lại với '+top.name+' để theo dõi kết quả.');
 }
 if(missing)lines.push('Có '+missing+' lượt của phạm vi nhân viên này thiếu mốc để lọc, chưa tính vào kết quả.');
 for(const e of [...bad,...list.filter(x=>!x.issues.length)]){
 lines.push('\n'+e.nv+' · '+e.name+' · GD '+(e.d?fmt(e.d):'chưa rõ')+' · Ghi nhận '+(e.at?e.at.slice(11)+' ngày '+fmt(e.at.slice(0,10)):'chưa rõ giờ'));
 lines.push('“'+(e.report||'Trống')+'”'+(e.feedback?' · Khách phản hồi: '+e.feedback:''));
 lines.push(e.issues.length?'Gợi ý cho '+e.nv+' — Với '+e.name+', anh/chị bổ sung giúp '+e.issues.join(', ')+'. '+(e.issues.includes(tests[2][0])?'Khách còn băn khoăn điều gì để Ban Giám đốc cùng tháo gỡ ạ?':'Anh/chị cần Ban Giám đốc hỗ trợ bước nào ạ?'):'Đã thấy thông tin về sản phẩm, chính sách, phản hồi và bước tiếp theo.');
 }
 if(bad.length)lines.push('\nMẫu gợi ý (chỉ điền điều đã xác nhận)\n“Tôi trao đổi với [người gặp] về [tên sản phẩm], đề xuất [giá, ưu đãi và điều kiện]. Khách cho biết [ý kiến, lý do]. Tôi sẽ [việc] vào [ngày, giờ]. Xin hỗ trợ [việc cụ thể hoặc chưa cần].”');
 return lines.join('\n');
}
const wants=q=>/(?:bao cao|khai bao|gop y|ra soat|kiem tra|tra cuu|xem|nhan vien|\bnv\b).*giao dich|giao dich (?:kh|khach hang)|khai bao (?:kh|khach hang)|bao cao (?:khach hang|kh\b)|giao dich.*(?:bao cao|khai bao)/.test(norm(q))&&!/xuat (?:file|excel|pdf|word)|gui zalo|thong ke bao cao|tong hop bao cao giao dich.*so kh da khai bao|phan tich nhanh|huyen phan tich|lich hen khach|lich su giao dich|phan tich sau|lich hen qua han|cham diem|ai da .*chua/.test(norm(q));
const follow=q=>/^(?:con |the |vay )?(?:hom (?:qua|nay|kia)|tuan (?:nay|truoc)|thang (?:nay|truoc)|(?:tu )?(?:ngay )?\d{1,2} \d{1,2}(?: \d{4})?(?: den (?:ngay )?\d{1,2} \d{1,2}(?: \d{4})?)?)(?: thi sao)?$/.test(norm(q));
root.HuyenReview={period,review,wants,flatten,quality,norm,follow};
})(globalThis);
HuyenReview.password=function(admin=false){
 return new Promise(resolve=>{
 const d=document.createElement('dialog');
 d.style.cssText='max-width:min(90vw,390px);padding:20px;border:0;border-radius:16px;background:white;color:#152944;font:16px system-ui';
 d.innerHTML='<form method="dialog"><strong>Báo cáo giao dịch khách hàng</strong><p>Nhập mật khẩu của mục báo cáo. Huyền chỉ giữ trong bộ nhớ đến khi tải lại trang. Không đọc mật khẩu qua micro.</p><input type="password" aria-label="Mật khẩu báo cáo" autocomplete="off" style="width:100%;box-sizing:border-box;padding:10px"><p><button value="yes">Mở báo cáo</button> <button value="no">Hủy</button></p></form>';
 if(admin){d.querySelector("strong").textContent="Quản trị module KPI";d.querySelector("p").textContent="Nhập mật khẩu quản trị module KPI để mở mục giao dịch. Chỉ dùng trong phiên này. Không đọc qua micro.";}
 document.body.append(d);d.onclose=()=>{resolve(d.returnValue==='yes'?d.querySelector('input').value:'');d.remove()};d.showModal();d.querySelector('input').focus();
 });
};
