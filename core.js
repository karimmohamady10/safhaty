// منطق مولّد صفحات الفريلانسر (بدون اعتماد خارجي) - يعمل في المتصفح وفي Node
(function (root) {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const slug = s => String(s).trim().toLowerCase().replace(/[^\u0600-\u06FFa-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

  function validate(d) {
    const errs = [];
    ['name','service','place','whatsapp','domain'].forEach(k => { if (!d[k] || !String(d[k]).trim()) errs.push('الحقل ناقص: ' + k); });
    if (d.whatsapp && !/^\+?\d{8,15}$/.test(String(d.whatsapp).replace(/\s/g,''))) errs.push('رقم واتساب غير صحيح');
    if (d.domain && !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(d.domain.replace(/^https?:\/\//,'').replace(/\/$/,''))) errs.push('الدومين غير صحيح');
    (d.packages||[]).forEach((p,i)=>{ if(p.price!=='' && isNaN(Number(p.price))) errs.push('سعر الباقة '+(i+1)+' لازم يكون رقم'); });
    return errs;
  }

  // عناوين البحث المقترحة: الخدمة × المكان × نية البحث (اقتراحات، مش أحجام بحث حقيقية)
  function keywordIdeas(d) {
    const s = d.service.trim(), p = d.place.trim();
    const pats = [
      [`${s} في ${p}`, 'تجارية محلية'], [`سعر ${s} في ${p}`, 'تسعير'],
      [`أفضل ${s}`, 'مقارنة'], [`كم تكلفة ${s}`, 'تسعير'],
      [`${s} للمشاريع الصغيرة`, 'شريحة'], [`إزاي أختار ${s}`, 'معلوماتية'],
      [`${s} بسعر مناسب`, 'تجارية'], [`أخطاء شائعة في ${s}`, 'معلوماتية']
    ];
    return pats.map(([k,i]) => ({ keyword: k, intent: i, note: 'اقتراح للتحقق في Search Console / Google Trends، مش رقم بحث مؤكد' }));
  }

  function jsonLd(d) {
    const url = 'https://' + d.domain.replace(/^https?:\/\//,'').replace(/\/$/,'') + '/';
    const offers = (d.packages||[]).filter(p=>p.name && p.price!=='').map(p => ({
      '@type':'Offer', name:p.name, price:String(Number(p.price)), priceCurrency:d.currency||'USD', description:p.desc||'' }));
    const o = { '@context':'https://schema.org', '@type':'ProfessionalService', name: d.name + ' - ' + d.service,
      url, areaServed: d.place, description: d.about||'', founder:{'@type':'Person', name:d.name} };
    if (offers.length) o.makesOffer = offers.map(of => ({'@type':'Offer', itemOffered:{'@type':'Service', name:of.name, description:of.description}, price:of.price, priceCurrency:of.priceCurrency}));
    return JSON.stringify(o, null, 2).replace(/</g,'\\u003c');
  }

  function title(d){ return `${d.service} في ${d.place} | ${d.name}`; }
  function metaDesc(d){
    const lo = (d.packages||[]).filter(p=>p.price!=='').map(p=>Number(p.price));
    const from = lo.length ? ` تبدأ من ${Math.min(...lo)} ${d.currency||'USD'}.` : '';
    let t = `${d.service} من ${d.name} في ${d.place}: ${d.about ? d.about.slice(0,70) : 'تسليم في الميعاد وتعديلات مضمونة'}.${from} كلمني على واتساب.`;
    return t.length > 160 ? t.slice(0,157) + '...' : t;
  }

  function seoScore(d, html) {
    const checks = [];
    const add = (ok, label, tip) => checks.push({ ok, label, tip });
    const t = title(d), m = metaDesc(d);
    add(t.length >= 25 && t.length <= 65, 'طول العنوان 25-65 حرف (' + t.length + ')', 'قصّر أو طوّل العنوان');
    add(m.length >= 70 && m.length <= 160, 'طول الوصف 70-160 حرف (' + m.length + ')', 'عدّل الوصف');
    add((d.about||'').trim().split(/\s+/).filter(Boolean).length >= 25, 'نبذة لا تقل عن 25 كلمة', 'اكتب نبذة أطول بتجربة حقيقية');
    add((d.faq||[]).filter(f=>f.q && f.a).length >= 3, '3 أسئلة شائعة أو أكثر', 'زوّد أسئلة بتجاوب اعتراضات العميل');
    add((d.packages||[]).filter(p=>p.name && p.price!=='').length >= 2, 'باقتان أو أكثر بأسعار واضحة', 'ضيف باقات بسعر');
    add((d.proof||[]).filter(Boolean).length >= 1, 'دليل حقيقي (عمل سابق أو رابط)', 'ضيف رابط مشروع حقيقي. التطبيق مش بيألف أعمال');
    add(/<h1>/.test(html) && (html.match(/<h1>/g)||[]).length === 1, 'H1 واحد فقط', '');
    add(/application\/ld\+json/.test(html), 'بيانات منظمة JSON-LD موجودة', '');
    add(/rel="canonical"/.test(html), 'رابط canonical موجود', '');
    add(/lang="ar" dir="rtl"/.test(html), 'اللغة والاتجاه معرّفين', '');
    const score = Math.round(100 * checks.filter(c=>c.ok).length / checks.length);
    return { score, checks };
  }

  function buildPage(d) {
    const url = 'https://' + d.domain.replace(/^https?:\/\//,'').replace(/\/$/,'') + '/';
    const wa = 'https://wa.me/' + String(d.whatsapp).replace(/\D/g,'') + '?text=' + encodeURIComponent('أهلاً ' + d.name + '، عايز أسأل عن ' + d.service);
    const pk = (d.packages||[]).filter(p=>p.name && p.price!=='').map(p => `<div class="card"><h3>${esc(p.name)}</h3><p class="price">${esc(p.price)} ${esc(d.currency||'USD')}</p><p>${esc(p.desc||'')}</p><a class="btn" href="${esc(wa)}">اطلب الباقة</a></div>`).join('\n');
    const faq = (d.faq||[]).filter(f=>f.q&&f.a).map(f => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('\n');
    const proof = (d.proof||[]).filter(Boolean).map(u => `<li><a href="${esc(u)}" rel="noopener">${esc(u)}</a></li>`).join('');
    const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title(d))}</title>
<meta name="description" content="${esc(metaDesc(d))}">
<link rel="canonical" href="${esc(url)}">
<script type="application/ld+json">
${jsonLd(d)}
</script>
<style>body{font-family:Tahoma,Arial,sans-serif;margin:0;color:#1b2430;line-height:1.8;background:#f7f9fb}main{max-width:860px;margin:auto;padding:24px}h1{font-size:1.9rem}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px}.card{background:#fff;border:1px solid #dde4ec;border-radius:12px;padding:16px}.price{font-size:1.4rem;font-weight:700;color:#0a7d5a}.btn{display:inline-block;background:#0a7d5a;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none}details{background:#fff;border:1px solid #dde4ec;border-radius:8px;padding:10px 14px;margin:8px 0}summary{cursor:pointer;font-weight:700}</style>
</head>
<body><main>
<h1>${esc(d.service)} في ${esc(d.place)}</h1>
<p>${esc(d.about||'')}</p>
<p><a class="btn" href="${esc(wa)}">كلمني على واتساب</a></p>
<h2>الباقات والأسعار</h2>
<div class="cards">
${pk}
</div>
${proof ? '<h2>أعمال سابقة</h2><ul>' + proof + '</ul>' : ''}
<h2>أسئلة شائعة</h2>
${faq}
<footer><p>${esc(d.name)} - ${esc(d.place)}</p></footer>
</main></body></html>`;
    return html;
  }

  // نسخة بلوجر: جسم فقط، كل التنسيق inline، بدون سكريبت خارجي. JSON-LD اختياري داخل الجسم
  function buildBlogger(d) {
    const wa = 'https://wa.me/' + String(d.whatsapp).replace(/\D/g,'') + '?text=' + encodeURIComponent('أهلاً ' + d.name + '، عايز أسأل عن ' + d.service);
    const btn = 'display:inline-block;background:#0a7d5a;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:bold';
    const box = 'background:#ffffff;border:1px solid #dde4ec;border-radius:12px;padding:16px';
    const pk = (d.packages||[]).filter(p=>p.name && p.price!=='').map(p => `<div style="${box}"><h3 style="margin:0 0 6px">${esc(p.name)}</h3><p style="font-size:1.4em;font-weight:bold;color:#0a7d5a;margin:0 0 6px">${esc(p.price)} ${esc(d.currency||'USD')}</p><p style="margin:0 0 10px">${esc(p.desc||'')}</p><a style="${btn}" href="${esc(wa)}" rel="noopener">اطلب الباقة</a></div>`).join('\n');
    const faq = (d.faq||[]).filter(f=>f.q&&f.a).map(f => `<details style="background:#ffffff;border:1px solid #dde4ec;border-radius:8px;padding:10px 14px;margin:8px 0"><summary style="cursor:pointer;font-weight:bold">${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('\n');
    const proof = (d.proof||[]).filter(Boolean).map(u => `<li><a href="${esc(u)}" rel="noopener">${esc(u)}</a></li>`).join('');
    return `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;line-height:1.8;color:#1b2430;text-align:right">
<p>${esc(d.about||'')}</p>
<p><a style="${btn}" href="${esc(wa)}" rel="noopener">كلمني على واتساب</a></p>
<h2>الباقات والأسعار</h2>
<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px">
${pk}
</div>
${proof ? '<h2>أعمال سابقة</h2><ul>' + proof + '</ul>' : ''}
<h2>أسئلة شائعة</h2>
${faq}
<p style="color:#5b6b7c">${esc(d.name)} - ${esc(d.place)}</p>
<script type="application/ld+json">
${jsonLd(d)}
</script>
</div>`;
  }

  // قالب بلوجر كامل (XML): الصفحة الرئيسية للمدونة = الصفحة المولّدة، وباقي الروابط تعرض مشاركات بلوجر العادية
  function buildBloggerTemplate(d) {
    const body = buildBlogger(d).replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, '');
    const ld = jsonLd(d);
    return `<?xml version="1.0" encoding="UTF-8" ?>
<!DOCTYPE html>
<html b:version='2' class='v2' expr:dir='data:blog.languageDirection' xmlns='http://www.w3.org/1999/xhtml' xmlns:b='http://www.google.com/2005/gml/b' xmlns:data='http://www.google.com/2005/gml/data' xmlns:expr='http://www.google.com/2005/gml/expr'>
<head>
<meta content='width=device-width, initial-scale=1' name='viewport'/>
<title><data:blog.pageTitle/></title>
<b:include data='blog' name='all-head-content'/>
<script type='application/ld+json'><![CDATA[
${ld}
]]></script>
<b:skin><![CDATA[
body{margin:0;background:#f7f9fb;font-family:Tahoma,Arial,sans-serif}
.safhaty-wrap{max-width:860px;margin:auto;padding:24px}
.navbar,.Navbar{display:none}
]]></b:skin>
</head>
<body>
<div class='safhaty-wrap'>
<b:if cond='data:blog.url == data:blog.homepageUrl'>
<h1 style='font-size:1.9em'>${esc(d.service)} في ${esc(d.place)}</h1>
${body}
<b:else/>
<b:section class='main' id='main' showaddelement='no'>
<b:widget id='Blog1' locked='true' title='Blog Posts' type='Blog' version='1'/>
</b:section>
</b:if>
</div>
</body>
</html>
`;
  }

  function sitemap(d) {
    const url = 'https://' + d.domain.replace(/^https?:\/\//,'').replace(/\/$/,'') + '/';
    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${esc(url)}</loc></url>\n</urlset>\n`;
  }
  function robots(d) {
    const url = 'https://' + d.domain.replace(/^https?:\/\//,'').replace(/\/$/,'') + '/';
    return `User-agent: *\nAllow: /\nSitemap: ${url}sitemap.xml\n`;
  }

  function generate(d) {
    const errors = validate(d);
    if (errors.length) return { errors };
    const html = buildPage(d);
    return { errors: [], html, jsonld: jsonLd(d), blogger: buildBlogger(d), bloggerTpl: buildBloggerTemplate(d), title: title(d), sitemap: sitemap(d), robots: robots(d), keywords: keywordIdeas(d), seo: seoScore(d, html) };
  }
  const api = { generate, validate, slug };
  if (typeof module !== 'undefined') module.exports = api; else root.SeoCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
