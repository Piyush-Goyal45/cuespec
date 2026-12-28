(function () {
  var root = document.documentElement;
  // on a phone the menu starts closed
  var menu = document.querySelector('.menu');
  var small = window.matchMedia('(max-width: 900px)');
  function fold() { menu.open = !small.matches; }
  small.addEventListener('change', fold);
  fold();

  document.getElementById('theme').addEventListener('click', function () {
    root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('cuespec.theme', root.dataset.theme); } catch (e) {}
  });

  // everything one would type or paste gets a button
  document.querySelectorAll('pre.copy').forEach(function (pre) {
    var words = pre.textContent;
    var button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Copy';
    button.addEventListener('click', function () {
      function done() {
        button.textContent = 'Copied';
        setTimeout(function () { button.textContent = 'Copy'; }, 2000);
      }
      function pick() { getSelection().selectAllChildren(pre.firstElementChild || pre); }
      navigator.clipboard ? navigator.clipboard.writeText(words).then(done, pick) : pick();
    });
    var box = document.createElement('div');
    box.className = 'copybox';
    pre.replaceWith(box);
    box.append(pre, button);
  });

  // a click shows a picture in its full size
  var big = document.createElement('dialog');
  big.className = 'big';
  big.setAttribute('aria-label', 'Picture');
  big.addEventListener('click', function () { big.close(); });
  document.body.append(big);
  document.querySelectorAll('main figure img').forEach(function (img) {
    img.tabIndex = 0;
    img.setAttribute('role', 'button');
    img.title = 'Show larger';
    function open() {
      big.replaceChildren(Object.assign(new Image(), { src: img.currentSrc || img.src, alt: img.alt }));
      big.showModal();
    }
    img.addEventListener('click', open);
    img.addEventListener('keydown', function (e) { if (e.key === 'Enter') open(); });
  });

  // which part of the page is being read
  var links = [].slice.call(document.querySelectorAll('.here a'));
  function mark() {
    var now = links[0];
    links.forEach(function (a) { if (document.getElementById(a.hash.slice(1)).getBoundingClientRect().top < 150) now = a; });
    if (innerHeight + scrollY > document.body.scrollHeight - 4) now = links[links.length - 1];
    links.forEach(function (a) { a.classList.toggle('on', a === now); });
  }
  if (links.length) {
    addEventListener('scroll', mark, { passive: true });
    mark();
  }

  // the docs were one long page once: old links still arrive where they should
  var MOVED = { words: 'concepts', ways: 'concepts#group', screen: 'interface', flow: 'flows', who: 'interface#read-a-step', all: 'interface#see-the-whole-product', change: 'editing', yellow: 'review', notes: 'review#add-notes', compare: 'compare', files: 'sharing#export-and-import-a-file', own: 'quickstart', team: 'sharing', tests: 'qa', live: 'live-view' };
  var old = MOVED[location.hash.slice(1)];
  if (old && /docs(\.html)?$/.test(location.pathname)) location.replace('docs/' + old.replace(/(#|$)/, '.html$1'));
})();
