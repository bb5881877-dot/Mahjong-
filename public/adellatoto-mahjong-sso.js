/**
 * ADELLATOTO Cross-Domain Mahjong SSO Bridge
 * Pasang script ini di website utama https://adellatoto.web1337.net
 * agar tombol Mahjong memulai pertukaran token aman ke https://mahjong2-mauve.vercel.app
 * tanpa membuat akun baru atau meminta login ulang.
 */
(function (global) {
  'use strict';

  var DEFAULT_GAME_ORIGIN = 'https://mahjong2-mauve.vercel.app';
  var GAME_ORIGIN = DEFAULT_GAME_ORIGIN;
  try {
    if (document.currentScript && document.currentScript.src) {
      var scriptOrigin = new URL(document.currentScript.src).origin;
      if (scriptOrigin && scriptOrigin !== 'null') {
        GAME_ORIGIN = scriptOrigin;
      }
    }
  } catch (_originErr) {
    GAME_ORIGIN = DEFAULT_GAME_ORIGIN;
  }

  function resolveFirebaseAuth(customAuth) {
    if (customAuth && typeof customAuth.onAuthStateChanged === 'function') {
      return customAuth;
    }
    if (global.ADELLATOTO_AUTH && typeof global.ADELLATOTO_AUTH.onAuthStateChanged === 'function') {
      return global.ADELLATOTO_AUTH;
    }
    if (global.firebase && typeof global.firebase.auth === 'function') {
      try {
        return global.firebase.auth();
      } catch (_e) {
        return null;
      }
    }
    return null;
  }

  function waitForCurrentUser(auth, timeoutMs) {
    if (!auth) return Promise.resolve(null);
    if (auth.currentUser) return Promise.resolve(auth.currentUser);
    if (typeof auth.onAuthStateChanged !== 'function') {
      return Promise.resolve(null);
    }

    return new Promise(function (resolve) {
      var settled = false;
      var unsubscribe = function () {};
      var timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        unsubscribe();
        resolve(auth.currentUser || null);
      }, timeoutMs || 1800);

      unsubscribe = auth.onAuthStateChanged(function (user) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        unsubscribe();
        resolve(user || null);
      });
    });
  }

  function readTokenFromFirebaseIndexedDb() {
    return new Promise(function (resolve) {
      if (!global.indexedDB) {
        resolve(null);
        return;
      }
      try {
        var req = global.indexedDB.open('firebaseLocalStorageDb');
        req.onerror = function () {
          resolve(null);
        };
        req.onsuccess = function () {
          var db = req.result;
          if (!db.objectStoreNames.contains('firebaseLocalStorage')) {
            resolve(null);
            return;
          }
          try {
            var tx = db.transaction(['firebaseLocalStorage'], 'readonly');
            var store = tx.objectStore('firebaseLocalStorage');
            var getAllReq = store.getAll();
            getAllReq.onerror = function () {
              resolve(null);
            };
            getAllReq.onsuccess = function () {
              var records = getAllReq.result || [];
              for (var i = 0; i < records.length; i++) {
                var val = records[i] && records[i].value;
                if (val && val.stsTokenManager && val.stsTokenManager.accessToken) {
                  resolve(val.stsTokenManager.accessToken);
                  return;
                }
              }
              resolve(null);
            };
          } catch (_txErr) {
            resolve(null);
          }
        };
      } catch (_err) {
        resolve(null);
      }
    });
  }

  async function resolveActiveIdToken(auth) {
    var user = await waitForCurrentUser(auth, 1800);
    if (user && typeof user.getIdToken === 'function') {
      return user.getIdToken(true);
    }

    // Fallback for Firebase modular bundles that do not expose auth globally
    var idbToken = await readTokenFromFirebaseIndexedDb();
    if (idbToken) return idbToken;

    try {
      for (var i = 0; i < global.localStorage.length; i++) {
        var key = global.localStorage.key(i);
        if (key && key.indexOf('firebase:authUser:') === 0) {
          var parsed = JSON.parse(global.localStorage.getItem(key) || '{}');
          if (parsed && parsed.stsTokenManager && parsed.stsTokenManager.accessToken) {
            return parsed.stsTokenManager.accessToken;
          }
        }
      }
    } catch (_lsErr) {
      // ignore storage errors
    }

    return null;
  }

  async function requestExchangeCode(auth, targetOrigin) {
    var idToken = await resolveActiveIdToken(auth);
    if (!idToken) {
      throw new Error('Pengguna belum login di ADELLATOTO.');
    }

    var exchangeEndpoint = (targetOrigin || GAME_ORIGIN) + '/api/auth/exchange-code';
    var res = await fetch(exchangeEndpoint, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + idToken,
        'Content-Type': 'application/json',
      },
    });
    var data = await res.json();
    if (!res.ok || !data.code) {
      throw new Error(data.error || 'Gagal membuat kode pertukaran sesi ADELLATOTO.');
    }
    return data.code;
  }

  async function launchMahjong(options) {
    var opts = options || {};
    var targetOrigin = opts.gameOrigin || GAME_ORIGIN;
    var auth = resolveFirebaseAuth(opts.auth);
    var code = await requestExchangeCode(auth, targetOrigin);
    var url = new URL(targetOrigin);
    url.searchParams.set('code', code);

    if (opts.newTab) {
      global.open(url.toString(), '_blank', 'noopener');
    } else {
      global.location.assign(url.toString());
    }
    return url.toString();
  }

  function handleAutoReturnRedirect(auth) {
    var params = new URLSearchParams(global.location.search);
    var gameRedirect = params.get('game_redirect');
    if (!gameRedirect) return;

    var parsed;
    try {
      parsed = new URL(gameRedirect);
    } catch (_err) {
      return;
    }
    if (parsed.origin !== GAME_ORIGIN && parsed.origin !== DEFAULT_GAME_ORIGIN) return;

    var tryRedirect = async function () {
      try {
        var code = await requestExchangeCode(auth, parsed.origin);
        parsed.searchParams.set('code', code);
        global.location.replace(parsed.toString());
      } catch (_err) {
        // User has not signed in yet; remain on ADELLATOTO login page
      }
    };

    if (auth && typeof auth.onAuthStateChanged === 'function') {
      auth.onAuthStateChanged(function (user) {
        if (user) void tryRedirect();
      });
    } else {
      void tryRedirect();
    }
  }

  function bindLaunchTriggers(auth) {
    var triggers = document.querySelectorAll(
      '[data-adellatoto-mahjong], a[href^="https://mahjong2-mauve.vercel.app"]'
    );
    triggers.forEach(function (el) {
      if (el.dataset.ssoBound === '1') return;
      el.dataset.ssoBound = '1';
      el.addEventListener('click', function (ev) {
        var resolvedAuth = resolveFirebaseAuth(auth);
        ev.preventDefault();
        launchMahjong({
          auth: resolvedAuth,
          newTab: el.getAttribute('target') === '_blank',
        }).catch(function (err) {
          console.error('[ADELLATOTO SSO] Gagal membuka Mahjong:', err);
          global.location.assign(GAME_ORIGIN);
        });
      });
    });
  }

  global.addEventListener('message', async function (event) {
    if (event.origin !== GAME_ORIGIN && event.origin !== DEFAULT_GAME_ORIGIN) return;
    var data = event.data;
    if (!data || data.type !== 'ADELLATOTO_REQUEST_AUTH_CODE') return;
    var auth = resolveFirebaseAuth();
    try {
      var code = await requestExchangeCode(auth, event.origin);
      if (event.source && typeof event.source.postMessage === 'function') {
        event.source.postMessage({ type: 'ADELLATOTO_AUTH_CODE', code: code }, event.origin);
      }
    } catch (err) {
      console.error('[ADELLATOTO SSO] Handshake postMessage gagal:', err);
    }
  });

  global.AdellatotoMahjongSSO = {
    launchMahjong: launchMahjong,
    init: function (options) {
      var auth = resolveFirebaseAuth(options && options.auth);
      handleAutoReturnRedirect(auth);
      bindLaunchTriggers(auth);
    },
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      global.AdellatotoMahjongSSO.init();
    });
  } else {
    global.AdellatotoMahjongSSO.init();
  }
})(window);
