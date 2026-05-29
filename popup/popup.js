document.addEventListener('DOMContentLoaded', () => {
  const toggleBtn = document.getElementById('toggleSwitch');

  // 初始化时读取本地存储
  chrome.storage.local.get(['isScraperEnabled'], (result) => {
    // 默认如果没设置过，默认为开启(true)或关闭(false)，这里设定默认开
    const isEnabled = result.isScraperEnabled !== undefined ? result.isScraperEnabled : true;
    toggleBtn.checked = isEnabled;
  });

  // 监听用户点击开关
  toggleBtn.addEventListener('change', (e) => {
    const isEnabled = e.target.checked;
    
    // 1. 保存状态到 storage
    chrome.storage.local.set({ isScraperEnabled: isEnabled }, () => {
      console.log('Scraper status updated to', isEnabled);
    });

    // 2. 实时热更新：向当前激活网页的内容脚本发布指令，瞬间显示/隐藏按钮
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0] && tabs[0].id) {
         chrome.tabs.sendMessage(tabs[0].id, { action: "toggleFloatBtn", state: isEnabled });
      }
    });
  });
});