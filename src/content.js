// 注入悬浮按钮并实现表格数据提取下载 (CSV)

function init() {
  // 防止重复注入
  if (document.getElementById('data-replication-btn-container')) return;

  const container = document.createElement('div');
  container.id = 'data-replication-btn-container';
  Object.assign(container.style, {
    position: 'fixed',
    bottom: '20px',
    right: '20px',
    zIndex: '999999',
    display: 'flex',
    flexDirection: 'column',
    gap: '10px'
  });

  const btnSingle = document.createElement('button');
  btnSingle.innerText = '下载本页(CSV)';
  styleButton(btnSingle, '#007bff');
  btnSingle.addEventListener('click', handleDownloadSingle);

  const btnAll = document.createElement('button');
  btnAll.id = 'data-replication-btn-all';
  btnAll.innerText = '下载全部(自动翻页)';
  styleButton(btnAll, '#28a745');
  btnAll.addEventListener('click', handleAutoPaginationDownload);

  container.appendChild(btnSingle);
  container.appendChild(btnAll);
  document.body.appendChild(container);
}

function styleButton(btn, bgColor) {
  Object.assign(btn.style, {
    padding: '10px 15px',
    backgroundColor: bgColor,
    color: '#fff',
    border: 'none',
    borderRadius: '4px',
    cursor: 'pointer',
    boxShadow: '0 4px 6px rgba(0,0,0,0.1)',
    fontSize: '14px',
    fontWeight: 'bold',
    transition: 'all 0.3s'
  });
}

// 核心解耦：提取单个容器的二维数据
function extractTableData(container) {
  // 兼容标准 table 标签与 ARIA role 规范
  const rowsNodes = container.querySelectorAll('tr, [role="row"]');
  const tableData = [];

  rowsNodes.forEach(row => {
    // 防范嵌套表格干扰：仅提取属于当前容器的直系行
    const closestContainer = row.closest('table, [role="table"], [role="grid"], [role="treegrid"]');
    if (closestContainer !== container) return;

    const rowData = [];
    const cells = row.querySelectorAll('th, td, [role="cell"], [role="gridcell"], [role="columnheader"]');
    
    if (cells.length === 0) return;

    cells.forEach(cell => {
      let text = cell.innerText.trim().replace(/"/g, '""');
      if (text.includes(',') || text.includes('\n') || text.includes('"')) {
        text = `"${text}"`;
      }
      rowData.push(text);
    });
    
    tableData.push(rowData.join(','));
  });

  return tableData;
}

// 核心扫描并合并提取该页所有表格
function scrapeCurrentPageTables() {
  const tableContainers = Array.from(document.querySelectorAll('table, [role="table"], [role="grid"], [role="treegrid"]'));
  if (tableContainers.length === 0) return [];

  const allExtractedTables = [];
  tableContainers.forEach(container => {
    const data = extractTableData(container);
    if (data.length > 0) allExtractedTables.push(data);
  });

  const mergedTables = [];
  allExtractedTables.forEach((currTable) => {
    if (mergedTables.length === 0) {
      mergedTables.push(currTable);
      return;
    }
    const prevTable = mergedTables[mergedTables.length - 1];
    const prevColsCount = prevTable[0].split(',').length;
    const currColsCount = currTable[0].split(',').length;
    
    if (prevColsCount === currColsCount) {
      // 栏目数量一致，判定为同一逻辑表，直接合并
      // 这里可以针对下一页做优化，翻下一页如果不想要合并旧表头，可以在外层剪裁第一行
      mergedTables[mergedTables.length - 1] = prevTable.concat(currTable);
    } else {
      mergedTables.push(currTable);
    }
  });
  return mergedTables;
}

// 供单页下载入口调用
function handleDownloadSingle() {
  const mergedTables = scrapeCurrentPageTables();
  if (mergedTables.length === 0) {
    alert('当前页面未找到具有明显结构的表格数据。');
    return;
  }
  downloadMergedData(mergedTables, `网页表格智能提取_单页_${new Date().getTime()}.csv`);
}

// 统一数据拼接下发格式（重构方法，由于原有逻辑与此类似，直接抽取使用）
function downloadMergedData(mergedTables, filename) {
  let csvContent = '\uFEFF'; 
  mergedTables.forEach((tableData, i) => {
    if (mergedTables.length > 1) {
       csvContent += `\n--- 表格 ${i + 1} ---\n`;
    }
    csvContent += tableData.join('\n') + '\n';
  });
  triggerLocalDownload(csvContent, filename);
}

// =======================
// 全自动翻页抓取模块
// =======================

const MAX_PAGES = 100;         // 防死循环大闸
const MAX_WAIT_MS = 15000;     // 动态轮询最大忍耐极限（15秒）
const POLL_INTERVAL_MS = 500;  // 每隔半秒偷偷检查一次数据刷新没
let isAutoScraping = false;

async function handleAutoPaginationDownload() {
  if (isAutoScraping) {
    alert("正在抓取中，请不要重复点击！");
    return;
  }

  const btnAll = document.getElementById('data-replication-btn-all');
  btnAll.innerText = '抓取中...';
  btnAll.style.backgroundColor = '#dc3545';
  isAutoScraping = true;

  let globalMergedTables = [];
  let currentPage = 1;
  let lastScrapedDataStr = "";

  while (currentPage <= MAX_PAGES && isAutoScraping) {
    btnAll.innerText = `抓取第 ${currentPage} 页...`;

    // 1. 抓取当前页面
    const currentTables = scrapeCurrentPageTables();
    if (currentTables.length === 0 && currentPage === 1) {
      alert("抓取终止：当前页面未找到任何表格数据。");
      break;
    }

    // 更新基准防线
    lastScrapedDataStr = JSON.stringify(currentTables);

    // 2. 合并当前页面数据到全局池
    globalMergedTables = mergeGlobalTables(globalMergedTables, currentTables, currentPage > 1);

    // 3. 寻找“下一页”按钮
    const nextBtn = findNextButton();
    if (!nextBtn) {
      alert(`抓取中止：无法在页面上识别到"下一页"按钮。`);
      break;
    }
    if (isButtonDisabled(nextBtn)) {
      alert("发现下一页按钮已置灰，抓取全部完成！");
      break;
    }

    // 4. 真人模拟点击翻页
    simulateHumanClick(nextBtn);

    // 5. 动态智能轮询：死缠烂打等数据刷新
    let waitedTime = 0;
    let dataChanged = false;
    
    btnAll.innerText = `等待第 ${currentPage + 1} 页加载...`;
    
    while (waitedTime < MAX_WAIT_MS) {
      await new Promise(resolve => setTimeout(resolve, POLL_INTERVAL_MS));
      waitedTime += POLL_INTERVAL_MS;
      
      const newTables = scrapeCurrentPageTables();
      const newDataStr = JSON.stringify(newTables);
      
      // 如果数据不一样了，立刻跳出轮询，成功！如果数据变空了(加载中)，也算变了！
      if (newDataStr !== lastScrapedDataStr) {
        dataChanged = true;
        
        // 虽然数据变了，但如果此刻 UI 库正在转圈圈(空表格)，稍微再等 0.5 秒避开骨架屏
        if (newTables.length === 0) {
            await new Promise(resolve => setTimeout(resolve, 500));
        }
        
        break; 
      }
    }

    if (!dataChanged) {
      alert(`抓取中止，自动结算并下载（等待了足足 ${MAX_WAIT_MS/1000} 秒数据依然没有任何变化，判定翻页已失效）`);
      break;
    }

    currentPage++;
  }

  // 恢复状态并触发下载
  btnAll.innerText = '下载全部(自动翻页)';
  btnAll.style.backgroundColor = '#28a745';
  isAutoScraping = false;

  if (globalMergedTables.length > 0) {
    downloadMergedData(globalMergedTables, `网页表格全量提取_共${currentPage}页_${new Date().getTime()}.csv`);
  }
}

// 模拟人类完整的鼠标操作（针对拦截原生 .click() 的反爬框架）
function simulateHumanClick(element) {
  const target = element.querySelector('a, button') || element;
  
  // 对于某些元素可能需要先触发 mouse 事件激活状态
  const events = ['mousedown', 'mouseup', 'click'];
  events.forEach(eventType => {
    const event = new MouseEvent(eventType, {
      view: window,
      bubbles: true,
      cancelable: true,
      buttons: 1
    });
    target.dispatchEvent(event);
  });
}

// 全局合并函数：将新页合并进总表
function mergeGlobalTables(globalTables, newTables, isNotFirstPage) {
  if (globalTables.length === 0) return newTables;
  
  // 按照索引逐张表对齐合并
  const result = [...globalTables];
  newTables.forEach((newTable, index) => {
    if (result[index]) {
      // 如果不是第一页翻滚产生的数据，第一行通常是表头 th，应该切掉避免重复产生表头
      const tableDataToAppend = isNotFirstPage ? newTable.slice(1) : newTable;
      result[index] = result[index].concat(tableDataToAppend);
    } else {
      result.push(newTable);
    }
  });
  return result;
}

// 启发式：寻找“下一页”按钮
function findNextButton() {
  // 更全面的 UI 库特征锚点
  const possibleSelectors = [
    '.btn-next',             // ElementUI / Element Plus
    '.ant-pagination-next',  // AntDesign
    '.van-pagination__next', // Vant
    '.t-pagination__btn-next', // TDesign
    '.ivu-page-next',        // View UI
    '.pagination-next',
    'li.next > a',           // Bootstrap
    'button.next',
    '[aria-label="Next page"]',
    '[aria-label="下一页"]',
    '[title="Next Page"]',
    '[title="下一页"]'
  ];

  let targetBtn = null;

  for (let sel of possibleSelectors) {
    const el = document.querySelector(sel);
    if (el) {
      targetBtn = el;
      break;
    }
  }

  // 兜底策略：文字暴力匹配
  if (!targetBtn) {
    const elements = Array.from(document.querySelectorAll('button, a, span, div.next, li'));
    for (let el of elements) {
      const text = (el.innerText || '').trim().toLowerCase();
      // 防御：不查太长的大文本块，真正的按钮字数很少
      if (text.length > 20) continue; 
      
      if (text === '下一页' || text === 'next' || text === '›' || text === '>>' || text === '下页' || text === '前进' || text === '>') {
        
        // 黑名单排雷，看看是不是上一个
        const clsAndAttrs = (el.className || '') + ' ' + (el.getAttribute('title') || '') + ' ' + (el.getAttribute('aria-label') || '');
        const lowerAttrs = clsAndAttrs.toLowerCase();
        
        if (lowerAttrs.includes('prev') || lowerAttrs.includes('left') || lowerAttrs.includes('上一页')) {
           continue; // 这个家伙有 prev 属性！是假冒的，继续找
        }
        
        targetBtn = el;
        break;
      }
    }
  }

  // Debug 视觉红框：如果找到了人，给它画个明显的红线方便排查
  if (targetBtn) {
    targetBtn.style.border = '3px solid red';
    targetBtn.style.boxSizing = 'border-box';
  }

  return targetBtn;
}

// 检查该按钮是否不具有可点击能力
function isButtonDisabled(btn) {
  // 原生 disabled 属性直接干掉
  if (btn.disabled) return true;
  
  // 必须精确匹配完整的 disabled 类名，防止包含字串误杀（如 disable-selection）
  if (btn.classList && (btn.classList.contains('disabled') || btn.classList.contains('is-disabled'))) {
    return true;
  }
  
  // 无障碍标签精确确认
  if (btn.getAttribute('aria-disabled') === 'true') return true;
  
  // 特殊：如果是 Antd 的 a 标签但在 disabled 父级容器下
  if (btn.closest && btn.closest('.ant-pagination-disabled')) return true;
  
  return false;
}

function triggerLocalDownload(csvContent, filename) {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  link.style.display = 'none';
  
  document.body.appendChild(link);
  link.click();
  
  // 清理临时 DOM 和释放 URL 对象内存
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// 页面加载完成后执行注入（带开关判定）
chrome.storage.local.get(['isScraperEnabled'], (result) => {
  const isEnabled = result.isScraperEnabled !== undefined ? result.isScraperEnabled : true;
  if (isEnabled) {
    init();
  }
});

// 监听弹窗（Popup）传来的热切换指令
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'toggleFloatBtn') {
    if (request.state) {
      init(); // 开启显示
    } else {
      // 销毁DOM闭嘴
      const container = document.getElementById('data-replication-btn-container');
      if (container) container.remove();
      isAutoScraping = false;
    }
  }
});
