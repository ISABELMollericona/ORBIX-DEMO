const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  goBack: () => ipcRenderer.send('go-back'),
  goForward: () => ipcRenderer.send('go-forward'),
  reload: () => ipcRenderer.send('reload'),
  minimize: () => ipcRenderer.send('minimize'),
  maximize: () => ipcRenderer.send('maximize'),
  close: () => ipcRenderer.send('close'),

  discoverNetworkPrinters: () => ipcRenderer.invoke('discover-network-printers'),
  listPrinters: () => ipcRenderer.invoke('list-printers'),
  printSilent: (html, opts) => ipcRenderer.invoke('print-silent', { html, opts }),
  printCurrent: (opts) => ipcRenderer.invoke('print-current', opts),
  printHtmlNetwork: (html, opts) => ipcRenderer.invoke('print-html-network', { html, opts }),
  exportPdf: (html, opts) => ipcRenderer.invoke('export-pdf', { html, opts }),
  savePdf: (html, opts, nombre) => ipcRenderer.invoke('save-pdf', { html, opts, nombre }),
  shareWhatsapp: (pdfBase64, nombre, telefono, mensaje) =>
    ipcRenderer.invoke('share-whatsapp', { pdfBase64, nombre, telefono, mensaje }),
  shareWhatsappPage: (datos) => ipcRenderer.invoke('share-whatsapp-page', datos),
});
