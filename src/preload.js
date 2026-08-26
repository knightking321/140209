const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('strategyLab', {
  getModels: () => ipcRenderer.invoke('lab:models'),
  selectStocks: (options) => ipcRenderer.invoke('lab:select', options),
  tradeBacktest: (options) => ipcRenderer.invoke('lab:trade', options),
  getStockDetail: (options) => ipcRenderer.invoke('lab:stock-detail', options),
  runBacktest: (options) => ipcRenderer.invoke('lab:backtest', options),
  runCompare: (options) => ipcRenderer.invoke('lab:compare', options),
  getDashboard: (options) => ipcRenderer.invoke('lab:dashboard', options),
  saveReport: (payload) => ipcRenderer.invoke('lab:save-report', payload),
  openPath: (targetPath) => ipcRenderer.invoke('lab:open-path', targetPath),
  openReports: () => ipcRenderer.invoke('lab:open-reports')
});
