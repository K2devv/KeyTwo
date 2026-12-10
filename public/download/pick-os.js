// Highlights the download for this device (kept out of the page so the CSP can forbid inline scripts).
;(function () {
  var ua = navigator.userAgent
  var os = /Android/i.test(ua) ? 'android' : /Windows/i.test(ua) ? 'windows' : /Mac OS X|Macintosh/i.test(ua) && !/iPhone|iPad/i.test(ua) ? 'mac' : /Linux/i.test(ua) ? 'linux' : /iPhone|iPad/i.test(ua) ? 'web' : null
  if (!os) return
  var link = document.querySelector('.dl[data-os="' + os + '"]')
  if (!link) return
  link.classList.add('mine')
  var main = document.getElementById('main-dl')
  main.href = link.href
  main.textContent = os === 'web' ? 'Open KeyTwo' : 'Download for ' + link.querySelector('b').textContent
  document.getElementById('main-sub').textContent = os === 'web' ? 'On iPhone, open it in Safari and choose Share → Add to Home Screen.' : 'Free. Other devices below.'
})()
