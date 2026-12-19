// Bayan landing page: language switch, neural-network backdrop, scroll reveals.
;(() => {
  const AR = {
    'nav.features': 'المزايا',
    'nav.skills': 'المهارات',
    'nav.privacy': 'الخصوصية',
    'nav.download': 'التنزيل',
    'hero.eyebrow': 'مجاني · مفتوح المصدر · يعمل دون إنترنت',
    'hero.title': 'ذكاؤك الاصطناعي الخاص،<br />بالعربية والإنجليزية.',
    'hero.lead':
      'يشغّل بيان نماذج ذكاء اصطناعي مفتوحة من Hugging Face بالكامل على جهازك. حاور واكتب وترجم واسأل عن مستنداتك — ولا شيء يغادر جهازك أبدًا.',
    'hero.fineprint': 'ويندوز 10 / 11 · بلا حساب',
    'hero.linux': 'متوفر أيضًا لنظام لينكس',
    'cta.download': 'تنزيل لنظام ويندوز',
    'cta.linux': 'تنزيل لنظام لينكس',
    'cta.github': 'عرض على GitHub',
    'features.kicker': 'ماذا يقدّم بيان',
    'features.title': 'كل ما تحتاجه، ولا شيء زائد.',
    'f1.t': 'يعمل على جهازك',
    'f1.d': 'تعمل النماذج على بطاقة الرسوميات أو المعالج لديك عبر llama.cpp. وبعد تنزيل النموذج يعمل بيان دون إنترنت بالكامل.',
    'f2.t': 'العربية والإنجليزية',
    'f2.d': 'واجهة كاملة من اليمين إلى اليسار، ونماذج عربية أولًا مثل ALLaM، وإجابات باللغة التي تكتب بها.',
    'f3.t': 'حاور مستنداتك',
    'f3.d': 'أرفق ملفات PDF ووورد وإكسل والنصوص، واحصل على إجابات مع مصادر تضغط عليها لترى المقطع الأصلي.',
    'f4.t': 'نماذج مفتوحة باختيارك',
    'f4.d': 'اختر من نماذج منتقاة للاستخدام اليومي والمستندات والبرمجة والتفكير. وبضغطة واحدة ترى أحدث ما صدر في Hugging Face مما يستطيع بيان تشغيله، أو أحضر أي نموذج GGUF.',
    'f5.t': 'يناسب جهازك',
    'f5.d': 'فحص سريع للجهاز يقترح نماذج تعمل جيدًا على عتادك — صغيرة وسريعة افتراضيًا، وأكبر حين يسمح جهازك.',
    'f6.t': 'بياناتك ملكك',
    'f6.d': 'بلا حساب ولا سحابة ولا تتبّع. محادثاتك في مجلد واحد يمكنك نسخه احتياطيًا أو نقله أو حذفه — وكل طلب شبكة مسجّل.',
    'f7.t': 'زر القتل',
    'f7.d': 'هذا الخيار يزيل كل أثر لبيان من جهازك: محادثاتك ومستنداتك ونماذجك وإعداداتك والتطبيق نفسه. يعرض لك كل ما سيُحذف أولًا ويطلب تأكيدك.',
    'f8.t': 'يُنشئ مستندات حقيقية',
    'f8.d': 'اطلب عرضًا أو تقريرًا أو جدولًا، واحصل على ملف باوربوينت أو وورد أو إكسل تفتحه وتعدّله. وينبّهك بيان إلى الأرقام التي لم تأتِ منك.',
    'f9.t': 'المهارات',
    'f9.d': 'علّم بيان كيف تحب أن يُنجز شيء ما، كردّ أو تقرير أو شرائح شركتك، فينجزه بالطريقة نفسها كلما طلبت.',
    'f10.t': 'مصمَّم ليكون آمنًا',
    'f10.d': 'نافذة التطبيق لا تصل إلى الإنترنت إطلاقًا، وكل نموذج يُنزّل يُطابَق مع الأصل، وتُرفض القوالب التي تحتوي على وحدات ماكرو.',
    'skills.kicker': 'المهارات',
    'skills.title': 'علّمه مرة، فينجزها بطريقتك دائمًا.',
    'skills.lead':
      'تخبر المهارة بيان أن يفعل شيئًا معيّنًا بطريقة معيّنة: ما الخطوات التي يتبعها، وما الأسلوب الذي يستخدمه، وما الذي يذكره أو يتركه. وأرفق بها الملفات التي ينبغي أن يعرفها، مثل سياسة الإرجاع أو قائمة الأسعار، واستخدمها كلما احتجتها.',
    'skills.s1': 'اشرح كيف تريد أن يُنجز العمل، وأرفق ما ينبغي أن يعرفه',
    'skills.s2': 'فعّلها في أي محادثة بكتابة <kbd>/</kbd>',
    'skills.s3': 'اطلب كالمعتاد، وسيتبع بيان طريقتك',
    'skills.e1t': 'الرد على شكوى',
    'skills.e1d': 'ابدأ بالاعتذار، والتزم بسياسة الإرجاع لدينا، واختم بالخطوة التالية.',
    'skills.e2t': 'التقرير الأسبوعي',
    'skills.e2d': 'الأقسام نفسها دائمًا: الملخص، ما أُنجز، المشكلات، الأسبوع القادم.',
    'skills.e3t': 'قائمة الطلبات',
    'skills.e3d': 'الأعمدة نفسها دائمًا وبالترتيب نفسه.',
    'skills.e4t': 'شرائح الشركة',
    'skills.e4d': 'استخدم قالب باوربوينت الخاص بنا وشعارنا وألواننا.',
    'skills.ready': 'جاهزة للاستخدام: العروض والتقارير وجداول البيانات ومحاضر الاجتماعات وخطط العمل والرسائل الرسمية.',
    'privacy.kicker': 'الخصوصية في التصميم',
    'privacy.title': 'Own your data',
    'privacy.lead':
      'لا يتصل بيان بالإنترنت إلا عندما تبحث عن نموذج أو تنزّله — ويمكنك رؤية كل هذه الطلبات داخل التطبيق. فعّل وضع عدم الاتصال فلا يتصل أبدًا.',
    'privacy.c1': 'لا تسجيل ولا دخول ولا ملف تعريفي',
    'privacy.c2': 'لا تحليلات ولا تقارير أعطال ولا بيانات استخدام',
    'privacy.c3': 'محادثات مؤقتة لا تُحفظ أبدًا',
    'privacy.c4': 'نسخ احتياطي أو تصدير أو حذف كل شيء بضغطة',
    'steps.kicker': 'ابدأ خلال دقائق',
    'steps.title': 'ثلاث خطوات لذكائك الاصطناعي الخاص.',
    's1.t': 'ثبّت بيان',
    's1.d': 'نزّل المثبّت وشغّله. بلا حساب وبلا نماذج مدمجة — ليبقى صغيرًا.',
    's2.t': 'افحص جهازك',
    's2.d': 'يتعرّف دليل الإعداد على جهازك ويقترح نموذجًا يناسبه، مثل Qwen3 أو ALLaM.',
    's3.t': 'ابدأ المحادثة',
    's3.d': 'اسأل عن أي شيء بالعربية أو الإنجليزية، وأرفق مستنداتك، وأبقِ كل شيء على جهازك.',
    'dl.title': 'نزّل بيان',
    'dl.lead': 'مجاني لنظامي ويندوز 10 و11، ولأنظمة أوبونتو وديبيان ومنت. الإصدار 0.1.0.',
    'dl.linux': 'لينكس: إصدار تجريبي لم يُختبر بعد على جهاز لينكس فعلي. افتح الملف لتثبيته، أو نفّذ <code>sudo apt install ./bayan_0.1.0_amd64.deb</code>',
    'req.ram': 'الذاكرة',
    'req.ramv': '8 جيجابايت كحد أدنى · 16 جيجابايت موصى بها',
    'req.disk': 'التخزين',
    'req.diskv': '3 جيجابايت فارغة + 1–9 جيجابايت لكل نموذج',
    'req.gpu': 'الرسوميات',
    'req.gpuv': 'اختيارية — بطاقات NVIDIA وAMD وIntel Arc تسرّعه',
    'dl.note': 'ويندوز: قد يظهر تنبيه <bdi>SmartScreen</bdi> للتطبيقات الجديدة. اضغط «<bdi>More info</bdi>» ثم «<bdi>Run anyway</bdi>».',
    'footer.made': 'صُنع بواسطة',
    'footer.os': 'مبني على البرمجيات المفتوحة: llama.cpp وHugging Face وElectron.'
  }

  // ---------- language ----------
  const nodes = [...document.querySelectorAll('[data-i18n]')]
  const EN = Object.fromEntries(nodes.map((n) => [n.dataset.i18n, n.innerHTML]))

  function setLang(lang) {
    document.documentElement.lang = lang
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
    const dict = lang === 'ar' ? AR : EN
    for (const n of nodes) if (dict[n.dataset.i18n]) n.innerHTML = dict[n.dataset.i18n]
    try {
      localStorage.setItem('bayan-lang', lang)
    } catch {}
  }

  let initial = 'en'
  try {
    initial = localStorage.getItem('bayan-lang') || ((navigator.language || '').toLowerCase().startsWith('ar') ? 'ar' : 'en')
  } catch {}
  if (initial === 'ar') setLang('ar')
  document.getElementById('lang').addEventListener('click', () => setLang(document.documentElement.lang === 'ar' ? 'en' : 'ar'))

  // ---------- card spotlight follows the pointer ----------
  for (const card of document.querySelectorAll('.card')) {
    card.addEventListener('pointermove', (e) => {
      const r = card.getBoundingClientRect()
      card.style.setProperty('--mx', `${e.clientX - r.left}px`)
      card.style.setProperty('--my', `${e.clientY - r.top}px`)
    })
  }

  // ---------- reveal sections on scroll ----------
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const targets = document.querySelectorAll('.section-head, .card, .privacy-card, .steps li, .download-card')
  if (!reduced && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target) }
      },
      { rootMargin: '0px 0px -8% 0px' }
    )
    targets.forEach((t, i) => {
      t.classList.add('reveal')
      t.style.transitionDelay = `${(i % 3) * 80}ms`
      io.observe(t)
    })
  }

  // ---------- neural-network backdrop ----------
  const canvas = document.getElementById('network')
  const ctx = canvas.getContext('2d')
  let w = 0, h = 0, dpr = 1, points = [], raf = 0

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2)
    w = canvas.clientWidth
    h = canvas.clientHeight
    canvas.width = w * dpr
    canvas.height = h * dpr
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const count = Math.round(Math.min(90, (w * h) / 16000))
    points = Array.from({ length: count }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      vx: (Math.random() - 0.5) * 0.25,
      vy: (Math.random() - 0.5) * 0.25,
      r: Math.random() * 1.6 + 0.6
    }))
  }

  function draw() {
    ctx.clearRect(0, 0, w, h)
    const max = 150
    for (let i = 0; i < points.length; i++) {
      const p = points[i]
      for (let j = i + 1; j < points.length; j++) {
        const q = points[j]
        const dx = p.x - q.x, dy = p.y - q.y
        const d = Math.hypot(dx, dy)
        if (d < max) {
          ctx.strokeStyle = `rgba(108,197,255,${(1 - d / max) * 0.22})`
          ctx.lineWidth = 1
          ctx.beginPath()
          ctx.moveTo(p.x, p.y)
          ctx.lineTo(q.x, q.y)
          ctx.stroke()
        }
      }
    }
    for (const p of points) {
      ctx.fillStyle = 'rgba(160,215,255,0.75)'
      ctx.beginPath()
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  function step() {
    for (const p of points) {
      p.x += p.vx
      p.y += p.vy
      if (p.x < -20) p.x = w + 20
      if (p.x > w + 20) p.x = -20
      if (p.y < -20) p.y = h + 20
      if (p.y > h + 20) p.y = -20
    }
    draw()
    raf = requestAnimationFrame(step)
  }

  resize()
  if (reduced) draw()
  else raf = requestAnimationFrame(step)
  addEventListener('resize', () => { resize(); if (reduced) draw() })
  document.addEventListener('visibilitychange', () => {
    if (reduced) return
    if (document.hidden) cancelAnimationFrame(raf)
    else raf = requestAnimationFrame(step)
  })
})()
