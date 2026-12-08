// Abre o RingLab numa aba ao clicar no ícone da extensão.
chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: chrome.runtime.getURL('app/index.html') });
});
