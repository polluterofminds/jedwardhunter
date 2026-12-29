(function(){
  var routes = {
    ''             : ['home',       'J. Edward Hunter — Author'],
    '#/'           : ['home',       'J. Edward Hunter — Author'],
    '#/books'      : ['home',       'Books — J. Edward Hunter', 'books'], // section on home
    '#/stories'    : ['stories',    'Stories — J. Edward Hunter'],
    '#/dispatch'   : ['dispatch',   'The Dispatch — J. Edward Hunter'],
    '#/about'      : ['about',      'About — J. Edward Hunter'],
    '#/free-story' : ['free-story', 'Get The Fence, Free — J. Edward Hunter']
  };

  var MAGNET_KEY = 'jeh-magnet-dismissed';
  var magnetModal = document.getElementById('magnetModal');

  function closeMagnetModal(){
    if(!magnetModal) return;
    magnetModal.classList.remove('open');
    magnetModal.setAttribute('aria-hidden','true');
    document.body.style.overflow = '';
  }

  function dismissMagnetModal(){
    try{ localStorage.setItem(MAGNET_KEY, '1'); }catch(e){}
    closeMagnetModal();
  }

  /* ----------------------------------------------------------
     DISPATCH FEED
     Substack serves RSS but sends no CORS header, so the browser
     cannot read the feed directly. This calls a same-origin
     endpoint (see api/dispatch.js) which proxies and caches it.
     If the call fails for any reason, the static cards already in
     the HTML stay exactly as they are — the section never empties.
     ---------------------------------------------------------- */
  var FEED_ENDPOINT = '/api/dispatch';

  function fmtDate(d){
    return d.toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'});
  }

  function buildCard(post){
    var a = document.createElement('a');
    a.className = 'card';
    a.href = post.link;
    a.rel = 'noopener';

    var date = document.createElement('span');
    date.className = 'date';
    date.textContent = fmtDate(new Date(post.date));

    var title = document.createElement('span');
    title.className = 'ct';
    title.textContent = post.title;

    var excerpt = document.createElement('span');
    excerpt.className = 'cx';
    excerpt.textContent = post.excerpt;

    var read = document.createElement('span');
    read.className = 'cr';
    read.innerHTML = 'Read <span class="arw" aria-hidden="true">&rarr;</span>';

    a.append(date, title, excerpt, read);
    return a;
  }

  function hydrateFeed(){
    var mounts = document.querySelectorAll('[data-feed]');
    if(!mounts.length) return;

    fetch(FEED_ENDPOINT, {headers:{'Accept':'application/json'}})
      .then(function(r){ if(!r.ok) throw new Error(r.status); return r.json(); })
      .then(function(posts){
        if(!Array.isArray(posts) || !posts.length) return; // keep the fallback
        mounts.forEach(function(mount){
          var limit = parseInt(mount.getAttribute('data-limit'),10) || 3;
          var fresh = posts.slice(0,limit);

          // If the feed matches what's already rendered, leave the DOM alone.
          var current = mount.querySelector('.ct');
          if(current && current.textContent.trim() === fresh[0].title) return;

          var frag = document.createDocumentFragment();
          fresh.forEach(function(p){ frag.appendChild(buildCard(p)); });

          mount.style.transition = 'opacity .2s var(--ease)';
          mount.style.opacity = '0';
          setTimeout(function(){
            mount.replaceChildren(frag);
            mount.style.opacity = '1';
          }, 200);
        });
      })
      .catch(function(){ /* static cards remain */ });
  }

  hydrateFeed();

  /* ----------------------------------------------------------
     KIT EMAIL SIGNUP
     Each .kit-form / .kit-msg pair posts to /api/subscribe, which
     requires a Turnstile token. The script loads when someone first
     touches a form, and a new widget is rendered per submit so the
     single-use token is always fresh. Most people never see it.
     ---------------------------------------------------------- */
  // The site key is public by design. Localhost uses Cloudflare's test key.
  var TURNSTILE_SITE_KEY = /^(localhost|127\.0\.0\.1)$/.test(location.hostname)
    ? '1x00000000000000000000AA'
    : '0x4AAAAAAG-DcvXuNYJ-dx_V';
  var FALLBACK_ERROR = 'Something went wrong — try again or email hello@jedwardhunter.com.';
  var turnstileReady;

  function loadTurnstile(){
    if(!turnstileReady){
      turnstileReady = new Promise(function(resolve, reject){
        var s = document.createElement('script');
        s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        s.onload = function(){ resolve(window.turnstile); };
        s.onerror = function(){
          turnstileReady = null; // let the next submit try again
          s.remove();
          reject(new Error('Turnstile failed to load'));
        };
        document.head.appendChild(s);
      });
    }
    return turnstileReady;
  }

  function getToken(form, onInteractive){
    return loadTurnstile().then(function(turnstile){
      var box = document.createElement('div');
      box.className = 'sub-check';
      form.appendChild(box);
      var id;
      return new Promise(function(resolve, reject){
        id = turnstile.render(box, {
          sitekey: TURNSTILE_SITE_KEY,
          action: 'subscribe',
          theme: 'dark',
          size: box.clientWidth < 300 ? 'compact' : 'flexible',
          appearance: 'interaction-only',
          retry: 'never',
          'response-field': false,
          callback: resolve,
          'before-interactive-callback': onInteractive,
          'error-callback': function(code){
            reject(new Error('Turnstile error ' + code));
            return true;
          }
        });
      }).finally(function(){
        if(id) turnstile.remove(id);
        box.remove();
      });
    });
  }

  document.querySelectorAll('.kit-form').forEach(function(kitForm){
    var kitMsg = kitForm.parentElement.querySelector('.kit-msg');
    var button = kitForm.querySelector('button');
    var emailInput = kitForm.querySelector('.kit-email');

    kitForm.addEventListener('focusin', function(){
      loadTurnstile().catch(function(){ /* retried on submit */ });
    }, {once:true});

    kitForm.addEventListener('submit', function(e){
      e.preventDefault();
      if(button.disabled) return;
      var email = emailInput.value.trim();
      if(!email) return;
      if(!emailInput.checkValidity()){
        kitMsg.textContent = 'Please enter a valid email address.';
        return;
      }
      button.disabled = true;
      kitMsg.textContent = 'One moment…';

      getToken(kitForm, function(){
        kitMsg.textContent = 'Please complete the quick check above.';
      })
      .then(function(token){
        kitMsg.textContent = 'One moment…';
        return fetch('/api/subscribe', {
          method: 'POST',
          headers: {'Content-Type':'application/json'},
          body: JSON.stringify({email: email, token: token})
        });
      })
      .then(function(r){
        return r.json().then(function(data){
          if(r.ok){
            kitForm.style.display = 'none';
            kitMsg.textContent = 'Almost there — check your inbox and click the link to confirm.';
            // Signing up from anywhere (a page section or the modal) satisfies
            // the offer, so the modal shouldn't nag this browser again. Leave
            // an open modal up so its confirmation message can be read.
            try{ localStorage.setItem(MAGNET_KEY, '1'); }catch(e){}
            return;
          }
          // 4xx messages are written for the visitor; 5xx ones are not.
          kitMsg.textContent = r.status < 500 && data.error ? data.error : FALLBACK_ERROR;
          button.disabled = false;
        });
      })
      .catch(function(){
        kitMsg.textContent = FALLBACK_ERROR;
        button.disabled = false;
      });
    });
  });

  // Lead magnet modal: close controls + first-load reveal.
  if(magnetModal){
    magnetModal.querySelectorAll('[data-modal-close]').forEach(function(el){
      el.addEventListener('click', dismissMagnetModal);
    });
    document.addEventListener('keydown', function(e){
      if(e.key === 'Escape' && magnetModal.classList.contains('open')) dismissMagnetModal();
    });

    var alreadyDismissed;
    try{ alreadyDismissed = !!localStorage.getItem(MAGNET_KEY); }catch(e){ alreadyDismissed = false; }

    if(!alreadyDismissed){
      setTimeout(function(){
        var stillClear;
        try{ stillClear = !localStorage.getItem(MAGNET_KEY); }catch(e){ stillClear = true; }
        // Skip on /free-story — that page is already this exact offer,
        // distraction-free, so a modal on top of it would be redundant.
        if(stillClear && location.hash.indexOf('free-story') === -1){
          magnetModal.classList.add('open');
          magnetModal.setAttribute('aria-hidden','false');
          document.body.style.overflow = 'hidden';
        }
      }, 1500);
    }
  }

  // Description / Praise tab toggle on stories page
  document.querySelectorAll('.tab-bar').forEach(function(bar){
    bar.querySelectorAll('.tab-btn').forEach(function(btn){
      btn.addEventListener('click', function(){
        var target = btn.getAttribute('aria-controls');
        bar.querySelectorAll('.tab-btn').forEach(function(b){
          b.classList.remove('active');
          b.setAttribute('aria-selected','false');
        });
        btn.classList.add('active');
        btn.setAttribute('aria-selected','true');
        var feature = bar.closest('.feature-body');
        feature.querySelectorAll('.tab-panel').forEach(function(p){
          p.classList.toggle('hidden', p.id !== target);
        });
      });
    });
  });

  // stagger the hero words in reading order
  document.querySelectorAll('.hero-line .w').forEach(function(w,i){
    w.style.setProperty('--d', (60 + i * 34) + 'ms');
  });

  var nav = document.getElementById('nav');
  var burger = document.querySelector('.burger');

  burger.addEventListener('click', function(){
    var open = nav.classList.toggle('open');
    burger.setAttribute('aria-expanded', String(open));
    burger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  });

  var io = 'IntersectionObserver' in window
    ? new IntersectionObserver(function(entries){
        entries.forEach(function(e){
          if(e.isIntersecting){ e.target.classList.add('in'); io.unobserve(e.target); }
        });
      }, {rootMargin:'0px 0px -8% 0px', threshold:.08})
    : null;

  function reveal(scope){
    var items = scope.querySelectorAll('.rv');
    if(!io){ items.forEach(function(n){ n.classList.add('in'); }); return; }
    items.forEach(function(n){ io.observe(n); });
  }

  function render(){
    var key = location.hash || '';
    var route = routes[key] || routes['#/'];

    document.querySelectorAll('.page').forEach(function(p){ p.classList.remove('active'); });
    var page = document.getElementById('page-' + route[0]);
    page.classList.add('active');
    document.title = route[1];
    document.body.classList.toggle('chromeless', route[0] === 'free-story');
    if(route[0] === 'free-story') closeMagnetModal();

    document.querySelectorAll('[data-nav]').forEach(function(a){
      if(a.getAttribute('data-nav') === (route[2] || route[0])) a.setAttribute('aria-current','page');
      else a.removeAttribute('aria-current');
    });

    nav.classList.remove('open');
    burger.setAttribute('aria-expanded','false');
    if(route[2]) document.getElementById(route[2]).scrollIntoView();
    else window.scrollTo(0,0);
    reveal(page);
  }

  // Book pages load this script too, but have no hash-routed sections.
  if(!document.getElementById('page-home')){
    reveal(document);
    return;
  }

  window.addEventListener('hashchange', render);
  // Clicking a link to the current hash fires no hashchange, so after scrolling
  // away from Books its links would do nothing without this.
  document.querySelectorAll('a[href="#/books"]').forEach(function(a){
    a.addEventListener('click', function(){ if(location.hash === '#/books') render(); });
  });
  render();
  reveal(document.querySelector('.site-foot'));
})();
