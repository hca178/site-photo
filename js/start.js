// 啟動。示範版會換掉這個檔案。
SP.app.start();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
