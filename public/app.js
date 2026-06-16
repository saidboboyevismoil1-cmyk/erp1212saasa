// Prevent iOS WKWebView horizontal scrolling / layout shifting when focusing inputs
window.addEventListener('scroll', function() {
  if (window.scrollX !== 0) {
    window.scrollTo(0, window.scrollY);
  }
});

// Global State
let products = [];
let sales = [];
let stats = {};
let salesChart = null;

// Determine backend API URL (especially for Capacitor iOS app)
let API_URL = '';
if (window.location.origin.startsWith('capacitor:')) {
  // For iOS Simulator, 'http://localhost:3005' is used. For physical devices, you can change this to your computer's local IP (e.g. 'http://192.168.1.100:3005')
  API_URL = 'http://localhost:3005';
}

// Override global fetch to prepend API_URL and add User Session Headers
const originalFetch = window.fetch;
window.fetch = function (resource, options) {
  let finalResource = resource;
  if (typeof resource === 'string' && resource.startsWith('/')) {
    finalResource = API_URL + resource;
  }
  
  const finalOptions = options || {};
  if (!finalOptions.headers) {
    finalOptions.headers = {};
  }
  
  // Convert standard headers object to Header representation if needed
  if (!(finalOptions.headers instanceof Headers)) {
    const currentUser = localStorage.getItem('currentUser');
    if (currentUser) {
      try {
        const userObj = JSON.parse(currentUser);
        if (userObj && userObj.id) {
          finalOptions.headers['x-user-id'] = userObj.id;
        }
      } catch (e) {
        console.error("Failed to parse currentUser from localStorage", e);
      }
    }
  }

  return originalFetch(finalResource, finalOptions).then(response => {
    if (response.status === 402) {
      // Trial expired
      const trialExpiredModal = document.getElementById('trial-expired-modal');
      if (trialExpiredModal) {
        trialExpiredModal.style.display = 'flex';
      }
      const erpContainer = document.getElementById('erp-container');
      if (erpContainer) {
        erpContainer.style.display = 'none';
      }
      const landingContainer = document.getElementById('landing-container');
      if (landingContainer) {
        landingContainer.style.display = '';
        showLandingSection('landing-main-view'); // Show main landing but trial overlay is on top
      }
    }
    return response;
  });
};

// DOM Elements
const navItems = document.querySelectorAll('.nav-item');
const tabContents = document.querySelectorAll('.tab-content');
const currentTabTitle = document.getElementById('current-tab-title');
const currentTabDesc = document.getElementById('current-tab-desc');

// Modals
const productModal = document.getElementById('product-modal');
const btnAddProductModal = document.getElementById('btn-add-product-modal');
const btnCloseModal = document.getElementById('btn-close-modal');

// Forms
const productForm = document.getElementById('product-form');
const saleForm = document.getElementById('sale-form');

// AI Scan Elements
const uploadZone = document.getElementById('upload-zone');
const aiImageInput = document.getElementById('ai-image-input');
const uploadPlaceholder = document.querySelector('.upload-placeholder');
const uploadPreviewContainer = document.querySelector('.upload-preview-container');
const uploadPreview = document.getElementById('upload-preview');
const btnRemoveImage = document.getElementById('btn-remove-image');
const aiLoader = document.querySelector('.ai-loader');

// Initialize Lucide Icons
function initIcons() {
  if (window.lucide) {
    window.lucide.createIcons();
  }
}

// Format Currency
function formatUZS(amount) {
  return new Intl.NumberFormat('uz-UZ', { style: 'decimal' }).format(amount) + ' UZS';
}

function formatProductPrice(amount, currency) {
  if (currency === 'USD') {
    const rate = parseFloat(localStorage.getItem('usdRate') || '12800');
    const uzsEquivalent = amount * rate;
    return `$${amount.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} <span style="font-size: 11px; color: var(--text-secondary); display: block;">(${formatUZS(uzsEquivalent)})</span>`;
  }
  return formatUZS(amount);
}

// Format Date
function formatDate(dateString) {
  const options = { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' };
  return new Date(dateString).toLocaleDateString('uz-UZ', options);
}

// Helper to check if running in a native/hybrid mobile app wrapper (Capacitor)
function checkIsMobileApp() {
  return !!window.Capacitor || 
         window.location.protocol === 'capacitor:' || 
         navigator.userAgent.includes('Capacitor') ||
         (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.cordova) ||
         window.location.href.includes('localhost:3005') === false;
}

// Document Load
document.addEventListener('DOMContentLoaded', () => {
  if (checkIsMobileApp()) {
    const landingContainer = document.getElementById('landing-container');
    if (landingContainer) {
      landingContainer.classList.add('mobile-app-mode');
    }
  }

  setupNavigation();
  setupModals();
  setupAIUpload();
  setupPOS();
  setupExcelExport();
  setupReportPrint();
  setupAuth();
  checkSession();
  
  // Load and setup store name setting
  const storeNameInput = document.getElementById('store-name-input');
  if (storeNameInput) {
    const savedName = localStorage.getItem('storeName');
    if (savedName) {
      storeNameInput.value = savedName;
    } else {
      localStorage.setItem('storeName', 'QURILISH ERP');
    }
    storeNameInput.addEventListener('input', (e) => {
      localStorage.setItem('storeName', e.target.value);
    });
  }

  // Load and setup USD rate setting
  const usdRateInput = document.getElementById('usd-rate-input');
  if (usdRateInput) {
    const savedRate = localStorage.getItem('usdRate');
    if (savedRate) {
      usdRateInput.value = savedRate;
    } else {
      localStorage.setItem('usdRate', '12800');
    }
    usdRateInput.addEventListener('input', (e) => {
      localStorage.setItem('usdRate', e.target.value);
      refreshData();
    });
  }
});

// 1. Navigation Setup
function setupNavigation() {
  const bottomNavItems = document.querySelectorAll('.bottom-nav-item');

  function selectTab(tabId) {
    // Update Sidebar Navigation Items
    navItems.forEach(n => {
      n.classList.remove('active');
      if (n.getAttribute('data-tab') === tabId) {
        n.classList.add('active');
      }
    });

    // Update Bottom Navigation Items
    bottomNavItems.forEach(n => {
      n.classList.remove('active');
      if (n.getAttribute('data-tab') === tabId) {
        n.classList.add('active');
      }
    });
    
    // Update Tab Views
    tabContents.forEach(content => {
      content.classList.remove('active');
      if (content.id === `tab-${tabId}`) {
        content.classList.add('active');
      }
    });
    
    // Update Header Text
    updateHeaderInfo(tabId);
  }

  navItems.forEach(item => {
    item.addEventListener('click', (e) => {
      e.preventDefault();
      const tabId = item.getAttribute('data-tab');
      selectTab(tabId);
    });
  });

  bottomNavItems.forEach(item => {
    item.addEventListener('click', (e) => {
      e.preventDefault();
      const tabId = item.getAttribute('data-tab');
      selectTab(tabId);
    });
  });
}

function updateHeaderInfo(tabId) {
  switch (tabId) {
    case 'dashboard':
      currentTabTitle.textContent = 'Dashboard';
      currentTabDesc.textContent = "Do'koningiz va omboringiz holati haqida umumiy hisobotlar";
      break;
    case 'statistika':
      currentTabTitle.textContent = 'Statistika va Moliya';
      currentTabDesc.textContent = "Daromad, foyda, chegirmalar va sotuvlar tahlili";
      break;
    case 'ombor':
      currentTabTitle.textContent = 'Ombor Nazorati';
      currentTabDesc.textContent = "Barcha mahsulotlar ro'yxati, narxlari va zaxira qoldiqlari";
      break;
    case 'sotuvlar':
      currentTabTitle.textContent = 'Sotuv Terminali (POS)';
      currentTabDesc.textContent = "Yangi sotuvlarni tezkor kiritish va tranzaksiyalar tarixi";
      break;
    case 'profil':
      currentTabTitle.textContent = 'Profil Sozlamalari';
      currentTabDesc.textContent = "Foydalanuvchi va do'kon ma'lumotlarini boshqarish";
      break;
  }
}

// 2. Data Refresh & Rendering
async function refreshData() {
  try {
    await Promise.all([
      fetchProducts(),
      fetchSales(),
      fetchStats()
    ]);
    
    renderStats();
    renderLowStock();
    renderDebts();
    renderProductsTable();
    renderRecentSales();
    renderSalesHistory();
    populatePOSProductSelect();
    renderCharts();
    initIcons();
  } catch (error) {
    console.error('Data refresh error:', error);
  }
}

async function fetchProducts() {
  const res = await fetch('/api/products');
  products = await res.json();
}

async function fetchSales() {
  const res = await fetch('/api/sales');
  sales = await res.json();
}

async function fetchStats() {
  const rate = localStorage.getItem('usdRate') || '12800';
  const res = await fetch(`/api/stats?usdRate=${rate}`);
  stats = await res.json();
}

function renderStats() {
  document.getElementById('stat-daily-profit').textContent = formatUZS(stats.dailyProfit || 0);
  document.getElementById('stat-monthly-profit').textContent = formatUZS(stats.monthlyProfit || 0);
  document.getElementById('stat-total-profit').textContent = formatUZS(stats.totalProfit || 0);
  document.getElementById('stat-stock-value').textContent = formatUZS(stats.totalStockValue || 0);
  document.getElementById('stat-total-debts').textContent = formatUZS(stats.totalDebts || 0);

  // Populate detailed statistics inside Statistika tab as well
  const totalRevenue = stats.totalRevenue || 0;
  const salesCount = stats.salesCount || 0;
  const averageBill = salesCount > 0 ? Math.round(totalRevenue / salesCount) : 0;

  document.getElementById('detailed-total-revenue').textContent = formatUZS(totalRevenue);
  document.getElementById('detailed-total-discounts').textContent = formatUZS(stats.totalDiscounts || 0);
  document.getElementById('detailed-total-profit').textContent = formatUZS(stats.totalProfit || 0);
  document.getElementById('detailed-sales-count').textContent = salesCount + ' ta';
  document.getElementById('detailed-average-bill').textContent = formatUZS(averageBill);
}

function renderLowStock() {
  const tbody = document.getElementById('low-stock-tbody');
  if (!tbody) return;
  tbody.innerHTML = '';
  
  const lowStockProducts = products.filter(p => p.stock <= 5);
  
  if (lowStockProducts.length === 0) {
    tbody.innerHTML = `<tr><td colspan="2" style="text-align: center; color: var(--text-secondary); padding: 12px;">Kam qolgan mahsulotlar yo'q</td></tr>`;
    return;
  }
  
  lowStockProducts.forEach(p => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><strong>${escapeHtml(p.name)}</strong></td>
      <td><span class="badge badge-danger">${p.stock} ${escapeHtml(p.unit)}</span></td>
    `;
    tbody.appendChild(tr);
  });
}

// Render Products Table with Search & Category Filter
function renderProductsTable() {
  const tbody = document.getElementById('products-tbody');
  const searchQuery = document.getElementById('inventory-search').value.toLowerCase();
  const categoryFilter = document.getElementById('category-filter').value;
  
  tbody.innerHTML = '';
  
  // Unique categories list to populate filter dropdown
  const categories = [...new Set(products.map(p => p.category))];
  const catFilter = document.getElementById('category-filter');
  const currentSelectedCat = catFilter.value;
  catFilter.innerHTML = '<option value="">Barcha Kategoriyalar</option>';
  categories.forEach(cat => {
    const opt = document.createElement('option');
    opt.value = cat;
    opt.textContent = cat;
    if (cat === currentSelectedCat) opt.selected = true;
    catFilter.appendChild(opt);
  });

  const filteredProducts = products.filter(p => {
    const matchesSearch = p.name.toLowerCase().includes(searchQuery) || p.category.toLowerCase().includes(searchQuery);
    const matchesCategory = !categoryFilter || p.category === categoryFilter;
    return matchesSearch && matchesCategory;
  });

  if (filteredProducts.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" style="text-align: center; color: var(--text-secondary); padding: 32px;">Mahsulotlar topilmadi.</td></tr>`;
    return;
  }

  filteredProducts.forEach(p => {
    const tr = document.createElement('tr');
    
    const imageHtml = p.image 
      ? `<img src="${p.image}" class="product-img" alt="${p.name}">`
      : `<div class="product-placeholder-img"><i data-lucide="package"></i></div>`;
      
    const stockClass = p.stock <= 5 ? 'badge-danger' : 'badge-primary';
    
    tr.innerHTML = `
      <td>${imageHtml}</td>
      <td><strong>${escapeHtml(p.name)}</strong></td>
      <td><span class="badge badge-primary">${escapeHtml(p.category)}</span></td>
      <td><span class="badge ${stockClass}">${p.stock}</span></td>
      <td>${escapeHtml(p.unit)}</td>
      <td>${formatProductPrice(p.buyPrice, p.currency)}</td>
      <td>${formatProductPrice(p.sellPrice, p.currency)}</td>
      <td>
        <div class="action-buttons">
          <button class="action-btn edit" onclick="editProduct('${p.id}')">
            <i data-lucide="edit-2"></i>
          </button>
          <button class="action-btn delete" onclick="deleteProduct('${p.id}')">
            <i data-lucide="trash-2"></i>
          </button>
        </div>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

// Setup Search & Filter events
document.getElementById('inventory-search').addEventListener('input', renderProductsTable);
document.getElementById('category-filter').addEventListener('change', renderProductsTable);

function renderRecentSales() {
  const tbody = document.getElementById('recent-sales-tbody');
  tbody.innerHTML = '';
  
  const recentSales = [...sales].sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 5);
  
  if (recentSales.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align: center; color: var(--text-secondary); padding: 16px;">Sotuvlar yo'q</td></tr>`;
    return;
  }
  
  recentSales.forEach(s => {
    const tr = document.createElement('tr');
    
    let productDetails = "";
    let totalQty = 0;
    let originalTotal = 0;
    let finalTotal = s.total !== undefined ? s.total : 0;
    let profit = s.profit !== undefined ? s.profit : 0;

    if (s.items && s.items.length > 0) {
      productDetails = s.items.map(item => `${item.productName} (${item.quantity} ${item.unit})`).join(', ');
      totalQty = s.items.reduce((acc, curr) => acc + curr.quantity, 0);
      originalTotal = s.subtotal;
    } else {
      productDetails = s.productName || 'Mahsulot';
      totalQty = s.quantity || 0;
      originalTotal = totalQty * (s.sellPrice || 0);
      finalTotal = originalTotal;
      profit = totalQty * ((s.sellPrice || 0) - (s.buyPrice || 0));
    }
    
    tr.innerHTML = `
      <td><strong title="${escapeHtml(productDetails)}">${escapeHtml(productDetails.length > 30 ? productDetails.substring(0, 30) + '...' : productDetails)}</strong></td>
      <td>${totalQty}</td>
      <td>${formatUZS(originalTotal)}</td>
      <td><strong>${formatUZS(finalTotal)}</strong></td>
      <td><span class="badge badge-success">+${formatUZS(profit)}</span></td>
    `;
    tbody.appendChild(tr);
  });
}

function renderSalesHistory() {
  const tbody = document.getElementById('sales-log-tbody');
  tbody.innerHTML = '';
  
  const sortedSales = [...sales].sort((a, b) => new Date(b.date) - new Date(a.date));
  
  if (sortedSales.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align: center; color: var(--text-secondary); padding: 32px;">Sotuv tarixi bo'sh.</td></tr>`;
    return;
  }
  
  sortedSales.forEach(s => {
    const tr = document.createElement('tr');
    
    let productDetails = "";
    let finalTotal = s.total !== undefined ? s.total : 0;
    let discount = s.discount || 0;
    let profit = s.profit !== undefined ? s.profit : 0;

    if (s.items && s.items.length > 0) {
      productDetails = s.items.map(item => `${item.productName} (${item.quantity} ${item.unit})`).join(', ');
    } else {
      productDetails = `${s.productName || 'Mahsulot'} (${s.quantity || 0})`;
      finalTotal = (s.quantity || 0) * (s.sellPrice || 0);
      profit = (s.quantity || 0) * ((s.sellPrice || 0) - (s.buyPrice || 0));
    }
    
    tr.innerHTML = `
      <td>${formatDate(s.date)}</td>
      <td><strong>${escapeHtml(productDetails)}</strong></td>
      <td><strong>${formatUZS(finalTotal)}</strong></td>
      <td>${formatUZS(discount)}</td>
      <td><span class="badge badge-success">+${formatUZS(profit)}</span></td>
    `;
    tbody.appendChild(tr);
  });
}

// Populate dropdown selector for Sales (re-purposed for autocomplete clear/load checks)
function populatePOSProductSelect() {
  const select = document.getElementById('sale-product-select');
  if (select) {
    select.value = '';
  }
  const searchInput = document.getElementById('pos-product-search');
  if (searchInput) {
    searchInput.value = '';
  }
}

// 3. Chart JS Setup
function renderCharts() {
  const ctx = document.getElementById('salesChart');
  if (!ctx) return;
  
  // Destroy existing chart to rebuild
  if (salesChart) {
    salesChart.destroy();
  }

  // Aggregate sales by date (last 7 days or entries)
  const aggregatedData = {};
  
  // Sort sales chronologically
  const sortedSales = [...sales].sort((a, b) => new Date(a.date) - new Date(b.date));
  
  sortedSales.forEach(s => {
    const day = new Date(s.date).toLocaleDateString('uz-UZ', { month: 'short', day: 'numeric' });
    if (!aggregatedData[day]) {
      aggregatedData[day] = { revenue: 0, profit: 0 };
    }
    
    let saleRevenue = 0;
    let saleProfit = 0;

    if (s.items && s.items.length > 0) {
      saleRevenue = s.total !== undefined ? s.total : s.subtotal;
      saleProfit = s.profit !== undefined ? s.profit : 0;
    } else {
      saleRevenue = (s.quantity || 0) * (s.sellPrice || 0);
      saleProfit = (s.quantity || 0) * ((s.sellPrice || 0) - (s.buyPrice || 0));
    }

    aggregatedData[day].revenue += saleRevenue;
    aggregatedData[day].profit += saleProfit;
  });

  const labels = Object.keys(aggregatedData);
  const revenueData = labels.map(l => aggregatedData[l].revenue);
  const profitData = labels.map(l => aggregatedData[l].profit);

  salesChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels: labels,
      datasets: [
        {
          label: 'Sotuv Summasi (UZS)',
          data: revenueData,
          borderColor: '#4f46e5',
          backgroundColor: 'rgba(79, 70, 229, 0.1)',
          fill: true,
          tension: 0.4,
          borderWidth: 3
        },
        {
          label: 'Sof Foyda (UZS)',
          data: profitData,
          borderColor: '#10b981',
          backgroundColor: 'rgba(16, 185, 129, 0.1)',
          fill: true,
          tension: 0.4,
          borderWidth: 3
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          labels: {
            color: '#f9fafb',
            font: { family: 'Outfit', size: 12 }
          }
        }
      },
      scales: {
        y: {
          grid: { color: 'rgba(255, 255, 255, 0.05)' },
          ticks: {
            color: '#9ca3af',
            font: { family: 'Outfit' },
            callback: function(value) {
              return value >= 1000 ? (value / 1000) + 'K' : value;
            }
          }
        },
        x: {
          grid: { color: 'rgba(255, 255, 255, 0.05)' },
          ticks: { color: '#9ca3af', font: { family: 'Outfit' } }
        }
      }
    }
  });
}

// 4. Modal Handlers
function setupModals() {
  const buyPriceInput = document.getElementById('product-buy-price');
  const markupPercentInput = document.getElementById('product-markup-percent');
  const sellPriceInput = document.getElementById('product-sell-price');
  const currencySelect = document.getElementById('product-currency');
  const buyAddon = document.getElementById('product-buy-addon');
  const sellAddon = document.getElementById('product-sell-addon');

  function updateCurrencyLabels() {
    const currency = currencySelect.value || 'UZS';
    if (buyAddon) buyAddon.textContent = currency;
    if (sellAddon) sellAddon.textContent = currency;
  }

  if (currencySelect) {
    currencySelect.addEventListener('change', updateCurrencyLabels);
  }

  function recalculateSellPrice() {
    const buyPrice = parseFloat(buyPriceInput.value) || 0;
    const markup = parseFloat(markupPercentInput.value) || 0;
    sellPriceInput.value = Math.round(buyPrice * (1 + markup / 100));
  }

  function recalculateMarkupPercent() {
    const buyPrice = parseFloat(buyPriceInput.value) || 0;
    const sellPrice = parseFloat(sellPriceInput.value) || 0;
    if (buyPrice > 0) {
      markupPercentInput.value = Math.round(((sellPrice - buyPrice) / buyPrice) * 100);
    } else {
      markupPercentInput.value = 0;
    }
  }

  buyPriceInput.addEventListener('input', recalculateSellPrice);
  markupPercentInput.addEventListener('input', recalculateSellPrice);
  sellPriceInput.addEventListener('input', recalculateMarkupPercent);

  btnAddProductModal.addEventListener('click', () => {
    openProductModal();
  });
  
  btnCloseModal.addEventListener('click', () => {
    closeProductModal();
  });
  
  // Close modal when clicking outside content
  productModal.addEventListener('click', (e) => {
    if (e.target === productModal) {
      closeProductModal();
    }
  });

  // Save/Add Product Form Submit
  productForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const id = document.getElementById('product-id').value;
    const productData = {
      name: document.getElementById('product-name').value,
      category: document.getElementById('product-category').value,
      unit: document.getElementById('product-unit').value,
      buyPrice: parseFloat(document.getElementById('product-buy-price').value),
      sellPrice: parseFloat(document.getElementById('product-sell-price').value),
      stock: parseFloat(document.getElementById('product-stock').value),
      image: document.getElementById('product-image-path').value,
      currency: document.getElementById('product-currency').value
    };

    try {
      let response;
      if (id) {
        // Edit Product
        response = await fetch(`/api/products/${id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(productData)
        });
      } else {
        // Create Product
        response = await fetch('/api/products', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(productData)
        });
      }

      if (response.ok) {
        closeProductModal();
        refreshData();
      } else {
        const err = await response.json();
        alert(err.error || 'Amalni bajarib bo\'lmadi');
      }
    } catch (error) {
      console.error('Save product error:', error);
    }
  });
}

function openProductModal(product = null) {
  productForm.reset();
  resetAIUploadUI();
  document.querySelector('#product-modal .modal').classList.remove('modal-lg');
  
  const currencySelect = document.getElementById('product-currency');
  const buyAddon = document.getElementById('product-buy-addon');
  const sellAddon = document.getElementById('product-sell-addon');

  function updateCurrencyLabels() {
    const currency = currencySelect.value || 'UZS';
    if (buyAddon) buyAddon.textContent = currency;
    if (sellAddon) sellAddon.textContent = currency;
  }
  
  if (product) {
    document.getElementById('modal-title').textContent = 'Mahsulotni Tahrirlash';
    document.getElementById('btn-save-text').textContent = 'O\'zgarishlarni Saqlash';
    document.getElementById('product-id').value = product.id;
    document.getElementById('product-name').value = product.name;
    document.getElementById('product-category').value = product.category;
    document.getElementById('product-unit').value = product.unit;
    if (currencySelect) {
      currencySelect.value = product.currency || 'UZS';
    }
    
    const buy = parseFloat(product.buyPrice) || 0;
    const sell = parseFloat(product.sellPrice) || 0;
    document.getElementById('product-buy-price').value = buy;
    document.getElementById('product-sell-price').value = sell;
    document.getElementById('product-markup-percent').value = buy > 0 ? Math.round(((sell - buy) / buy) * 100) : 20;

    document.getElementById('product-stock').value = product.stock;
    document.getElementById('product-image-path').value = product.image;
    
    if (product.image) {
      uploadPlaceholder.style.display = 'none';
      uploadPreview.src = product.image;
      uploadPreviewContainer.style.display = 'block';
    }
  } else {
    document.getElementById('modal-title').textContent = 'Yangi Mahsulot Qo\'shish';
    document.getElementById('btn-save-text').textContent = 'Saqlash';
    document.getElementById('product-id').value = '';
    document.getElementById('product-image-path').value = '';
    if (currencySelect) {
      currencySelect.value = 'UZS';
    }
  }
  
  updateCurrencyLabels();
  productModal.classList.add('active');
}

function closeProductModal() {
  productModal.classList.remove('active');
  document.querySelector('#product-modal .modal').classList.remove('modal-lg');
}

// Global actions linked to buttons
window.editProduct = function(id) {
  const product = products.find(p => p.id === id);
  if (product) {
    openProductModal(product);
  }
};

window.deleteProduct = async function(id) {
  if (confirm('Ushbu mahsulotni o\'chirmoqchimisiz? Bu mahsulot bilan bog\'liq barcha ombor yozuvlari o\'chadi.')) {
    try {
      const res = await fetch(`/api/products/${id}`, { method: 'DELETE' });
      if (res.ok) {
        refreshData();
      }
    } catch (e) {
      console.error(e);
    }
  }
};

// 5. AI Image Upload & Processing
// Global scanned products state
let scannedProducts = [];

function setupAIUpload() {
  const btnSaveAllAi = document.getElementById('btn-save-all-ai');
  const aiMultipleResults = document.getElementById('ai-multiple-results');
  const aiProductsListTbody = document.getElementById('ai-products-list-tbody');
  const aiGlobalMarkupInput = document.getElementById('ai-global-markup');

  if (aiGlobalMarkupInput) {
    aiGlobalMarkupInput.addEventListener('input', () => {
      const markup = parseFloat(aiGlobalMarkupInput.value) || 0;
      const buyInputs = document.querySelectorAll('.edit-ai-buy');
      const sellInputs = document.querySelectorAll('.edit-ai-sell');
      for (let i = 0; i < buyInputs.length; i++) {
        const buyVal = parseFloat(buyInputs[i].value) || 0;
        sellInputs[i].value = Math.round(buyVal * (1 + markup / 100));
      }
    });
  }

  uploadZone.addEventListener('click', (e) => {
    // Prevent triggering uploadZone click when clicking delete image
    if (e.target.closest('#btn-remove-image')) return;
    aiImageInput.click();
  });
  
  aiImageInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    // Show Preview
    const reader = new FileReader();
    reader.onload = (event) => {
      uploadPlaceholder.style.display = 'none';
      uploadPreview.src = event.target.result;
      uploadPreviewContainer.style.display = 'block';
    };
    reader.readAsDataURL(file);

    // Call API for AI analysis
    const formData = new FormData();
    formData.append('image', file);

    // Set Loading state
    aiLoader.style.display = 'flex';
    uploadPreviewContainer.style.opacity = '0.3';
    
    // Hide previous results
    aiMultipleResults.style.display = 'none';
    productForm.style.display = 'block';
    
    try {
      const response = await fetch('/api/analyze-image', {
        method: 'POST',
        body: formData
      });
      
      if (response.ok) {
        const data = await response.json();
        
        if (data.products && data.products.length > 1) {
          // Hide single form, show multiple results
          productForm.style.display = 'none';
          aiMultipleResults.style.display = 'block';
          document.querySelector('#product-modal .modal').classList.add('modal-lg');
          scannedProducts = data.products;
          
          aiProductsListTbody.innerHTML = '';
          scannedProducts.forEach((p, idx) => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
              <td><input type="text" value="${escapeHtml(p.name)}" class="edit-ai-name" data-idx="${idx}"></td>
              <td><input type="text" value="${escapeHtml(p.category)}" class="edit-ai-category" data-idx="${idx}"></td>
              <td>
                <select class="edit-ai-unit" data-idx="${idx}">
                  <option value="dona" ${p.unit === 'dona' ? 'selected' : ''}>dona</option>
                  <option value="kg" ${p.unit === 'kg' ? 'selected' : ''}>kg</option>
                  <option value="metr" ${p.unit === 'metr' ? 'selected' : ''}>metr</option>
                  <option value="qop" ${p.unit === 'qop' ? 'selected' : ''}>qop</option>
                  <option value="litr" ${p.unit === 'litr' ? 'selected' : ''}>litr</option>
                  <option value="m3" ${p.unit === 'm3' ? 'selected' : ''}>m³</option>
                </select>
              </td>
              <td><input type="number" value="${p.buyPriceEstimate || 0}" class="edit-ai-buy" data-idx="${idx}" style="width: 90px;"></td>
              <td><input type="number" value="${p.sellPriceEstimate || 0}" class="edit-ai-sell" data-idx="${idx}" style="width: 90px;"></td>
              <td><input type="number" value="${p.stock || 0}" class="edit-ai-stock" data-idx="${idx}" style="width: 70px;"></td>
            `;
            aiProductsListTbody.appendChild(tr);
          });
        } else if (data.products && data.products.length === 1) {
          // Auto fill single product form
          const p = data.products[0];
          document.getElementById('product-name').value = p.name || '';
          document.getElementById('product-category').value = p.category || '';
          document.getElementById('product-unit').value = p.unit || 'dona';
          document.getElementById('product-buy-price').value = p.buyPriceEstimate || '';
          document.getElementById('product-sell-price').value = p.sellPriceEstimate || '';
          document.getElementById('product-stock').value = p.stock || 0;
          document.getElementById('product-image-path').value = p.image || '';
        } else {
          alert('Mahsulotlar aniqlanmadi');
        }
      } else {
        const error = await response.json();
        alert('AI tahlil xatosi: ' + error.error);
      }
    } catch (error) {
      console.error(error);
      alert('Rasmni yuklashda muammo yuz berdi');
    } finally {
      aiLoader.style.display = 'none';
      uploadPreviewContainer.style.opacity = '1';
    }
  });

  btnRemoveImage.addEventListener('click', (e) => {
    e.stopPropagation();
    resetAIUploadUI();
  });

  // Save all items from AI multiple list
  btnSaveAllAi.addEventListener('click', async () => {
    const names = document.querySelectorAll('.edit-ai-name');
    const categories = document.querySelectorAll('.edit-ai-category');
    const units = document.querySelectorAll('.edit-ai-unit');
    const buyPrices = document.querySelectorAll('.edit-ai-buy');
    const sellPrices = document.querySelectorAll('.edit-ai-sell');
    const stocks = document.querySelectorAll('.edit-ai-stock');

    const productsToSave = [];
    for (let i = 0; i < names.length; i++) {
      productsToSave.push({
        name: names[i].value,
        category: categories[i].value,
        unit: units[i].value,
        buyPrice: parseFloat(buyPrices[i].value) || 0,
        sellPrice: parseFloat(sellPrices[i].value) || 0,
        stock: parseFloat(stocks[i].value) || 0,
        image: scannedProducts[i]?.image || ''
      });
    }

    btnSaveAllAi.disabled = true;
    btnSaveAllAi.textContent = 'Saqlanmoqda...';

    try {
      // Save all products sequentially
      for (const prod of productsToSave) {
        await fetch('/api/products', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(prod)
        });
      }
      closeProductModal();
      refreshData();
    } catch (e) {
      console.error(e);
      alert('Mahsulotlarni saqlashda xatolik yuz berdi');
    } finally {
      btnSaveAllAi.disabled = false;
      btnSaveAllAi.textContent = 'Barcha mahsulotlarni omborga kiritish';
    }
  });
}

function resetAIUploadUI() {
  aiImageInput.value = '';
  uploadPreview.src = '';
  uploadPreviewContainer.style.display = 'none';
  uploadPlaceholder.style.display = 'block';
  aiLoader.style.display = 'none';
  document.getElementById('product-image-path').value = '';
  document.getElementById('ai-multiple-results').style.display = 'none';
  productForm.style.display = 'block';
}

// 6. POS (Sales Terminal) logic with Cart and Discounts
let posCart = [];

function setupPOS() {
  // POS History toggle
  const btnTogglePosHistory = document.getElementById('btn-toggle-pos-history');
  const posGrid = document.querySelector('.pos-grid');
  if (btnTogglePosHistory && posGrid) {
    btnTogglePosHistory.addEventListener('click', () => {
      posGrid.classList.toggle('history-active');
      const isActive = posGrid.classList.contains('history-active');
      if (isActive) {
        btnTogglePosHistory.innerHTML = `<i data-lucide="history" style="width: 16px; height: 16px;"></i><span>Tarixni Yopish</span>`;
      } else {
        btnTogglePosHistory.innerHTML = `<i data-lucide="history" style="width: 16px; height: 16px;"></i><span>Sotuv Tarixini Ko'rish</span>`;
      }
      initIcons();
    });
  }

  const addItemForm = document.getElementById('pos-add-item-form');
  const select = document.getElementById('sale-product-select');
  const quantityInput = document.getElementById('sale-quantity');
  const priceInput = document.getElementById('sale-price');
  
  const unitAddon = document.getElementById('sale-unit-addon');
  const stockHint = document.getElementById('sale-stock-hint');
  const originalPriceHint = document.getElementById('sale-original-price-hint');
  
  const cartTableWrapper = document.getElementById('cart-table-wrapper');
  const cartEmptyPlaceholder = document.getElementById('cart-empty-placeholder');
  const cartItemsTbody = document.getElementById('cart-items-tbody');
  
  const discountInput = document.getElementById('pos-discount');
  const cartSubtotalPreview = document.getElementById('cart-subtotal-preview');
  const cartDiscountPreview = document.getElementById('cart-discount-preview');
  const saleTotalPreview = document.getElementById('sale-total-preview');
  
  const btnCheckoutCart = document.getElementById('btn-checkout-cart');

  const paymentTypeSelect = document.getElementById('pos-payment-type');
  const customerGroup = document.getElementById('pos-customer-group');
  const customerNameInput = document.getElementById('pos-customer-name');
  const customerPhoneGroup = document.getElementById('pos-phone-group');
  const customerPhoneInput = document.getElementById('pos-customer-phone');

  // Change payment type event
  paymentTypeSelect.addEventListener('change', () => {
    if (paymentTypeSelect.value === 'nasiya') {
      customerGroup.style.display = 'block';
      customerNameInput.required = true;
      customerPhoneGroup.style.display = 'block';
      customerPhoneInput.required = true;
    } else {
      customerGroup.style.display = 'none';
      customerNameInput.required = false;
      customerNameInput.value = '';
      customerPhoneGroup.style.display = 'none';
      customerPhoneInput.required = false;
      customerPhoneInput.value = '';
    }
  });

  const productSearchInput = document.getElementById('pos-product-search');
  const suggestionsBox = document.getElementById('pos-search-suggestions');
  const saleProductSelectHidden = document.getElementById('sale-product-select');

  // Show suggestions when input is focused or clicked
  productSearchInput.addEventListener('focus', () => {
    renderPOSSuggestions(productSearchInput.value);
  });

  // Filter and show suggestions on input
  productSearchInput.addEventListener('input', () => {
    renderPOSSuggestions(productSearchInput.value);
  });

  // Hide suggestions when clicking outside
  document.addEventListener('click', (e) => {
    if (!productSearchInput.contains(e.target) && !suggestionsBox.contains(e.target)) {
      suggestionsBox.style.display = 'none';
    }
  });

  function renderPOSSuggestions(query) {
    suggestionsBox.innerHTML = '';
    const q = query.toLowerCase();
    
    // Filter products with matching name/category
    const filtered = products.filter(p => {
      return p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q);
    });

    if (filtered.length === 0) {
      suggestionsBox.innerHTML = '<div style="padding: 10px; color: var(--text-secondary); text-align: center; font-size: 13px;">Mahsulotlar topilmadi</div>';
      suggestionsBox.style.display = 'block';
      return;
    }

    const rate = parseFloat(localStorage.getItem('usdRate') || '12800');

    filtered.forEach(p => {
      const div = document.createElement('div');
      div.className = 'pos-suggestion-item';
      
      const stockColor = p.stock <= 5 ? 'var(--danger)' : 'var(--success)';
      const isOutOfStock = p.stock <= 0;

      const isUSD = p.currency === 'USD';
      const resolvedPriceUZS = isUSD ? (p.sellPrice * rate) : p.sellPrice;
      const displayPrice = isUSD ? `$${p.sellPrice} (${formatUZS(resolvedPriceUZS)})` : formatUZS(p.sellPrice);

      div.innerHTML = `
        <div class="item-details">
          <span class="item-name">${escapeHtml(p.name)}</span>
          <span class="item-meta">${escapeHtml(p.category)} | ${displayPrice}</span>
        </div>
        <span class="item-stock" style="color: ${stockColor};">
          ${isOutOfStock ? 'Zaxirada yo\'q' : `${p.stock} ${escapeHtml(p.unit)}`}
        </span>
      `;

      div.addEventListener('click', () => {
        productSearchInput.value = p.name;
        saleProductSelectHidden.value = p.id;
        suggestionsBox.style.display = 'none';
        
        // Trigger manual change behavior
        triggerProductSelect(p);
      });

      suggestionsBox.appendChild(div);
    });

    suggestionsBox.style.display = 'block';
  }

  function triggerProductSelect(product) {
    const isUSD = product.currency === 'USD';
    const rate = parseFloat(localStorage.getItem('usdRate') || '12800');
    const resolvedPriceUZS = isUSD ? (product.sellPrice * rate) : product.sellPrice;

    unitAddon.textContent = product.unit;
    stockHint.textContent = `Zaxira: ${product.stock} ${product.unit}`;
    
    if (isUSD) {
      originalPriceHint.textContent = `Standart: $${product.sellPrice} (${formatUZS(resolvedPriceUZS)})`;
    } else {
      originalPriceHint.textContent = `Standart: ${formatUZS(product.sellPrice)}`;
    }
    
    priceInput.value = Math.round(resolvedPriceUZS);
    quantityInput.max = product.stock;
    quantityInput.value = 1;
  }

  function resetPOSHints() {
    unitAddon.textContent = '-';
    stockHint.textContent = 'Zaxira: 0';
    originalPriceHint.textContent = 'Standart: 0 UZS';
    priceInput.value = '';
    quantityInput.value = '';
  }

  // Add Item to Cart
  addItemForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const productId = select.value;
    const qty = parseFloat(quantityInput.value);
    const price = parseFloat(priceInput.value);

    if (!productId || isNaN(qty) || isNaN(price)) {
      alert("Iltimos mahsulot, miqdor va narxni to'g'ri kiriting.");
      return;
    }

    const product = products.find(p => p.id === productId);
    if (!product) return;

    // Check stock limits (factor in existing cart items)
    const existingInCart = posCart.find(item => item.productId === productId);
    const totalProposedQty = qty + (existingInCart ? existingInCart.quantity : 0);
    
    if (totalProposedQty > product.stock) {
      alert(`Omborda yetarli mahsulot yo'q. Zaxira: ${product.stock} ${product.unit}`);
      return;
    }

    if (existingInCart) {
      existingInCart.quantity = totalProposedQty;
      existingInCart.sellPrice = price; // update to latest custom price
    } else {
      posCart.push({
        productId,
        productName: product.name,
        quantity: qty,
        sellPrice: price,
        unit: product.unit
      });
    }

    addItemForm.reset();
    resetPOSHints();
    renderCart();
  });

  // Render Cart Table and Update Totals
  function renderCart() {
    cartItemsTbody.innerHTML = '';
    
    if (posCart.length === 0) {
      cartTableWrapper.style.display = 'none';
      cartEmptyPlaceholder.style.display = 'block';
      return;
    }

    cartTableWrapper.style.display = 'block';
    cartEmptyPlaceholder.style.display = 'none';

    let subtotal = 0;

    posCart.forEach((item, index) => {
      const itemTotal = item.quantity * item.sellPrice;
      subtotal += itemTotal;

      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><strong>${escapeHtml(item.productName)}</strong></td>
        <td>${item.quantity} ${item.unit}</td>
        <td>${formatUZS(item.sellPrice)}</td>
        <td><strong>${formatUZS(itemTotal)}</strong></td>
        <td>
          <button type="button" class="action-btn delete" onclick="removeFromPOSCart(${index})" style="padding: 2px;">
            <i data-lucide="trash-2" style="width: 16px; height: 16px;"></i>
          </button>
        </td>
      `;
      cartItemsTbody.appendChild(tr);
    });

    initIcons();
    calculateCartTotals(subtotal);
  }

  // Calculate cart subtotal, discount, and final paid total
  function calculateCartTotals(subtotal) {
    const discount = parseFloat(discountInput.value) || 0;
    const finalTotal = Math.max(0, subtotal - discount);

    cartSubtotalPreview.textContent = formatUZS(subtotal);
    cartDiscountPreview.textContent = formatUZS(discount);
    saleTotalPreview.textContent = formatUZS(finalTotal);
  }

  // Handle Discount Input change
  discountInput.addEventListener('input', () => {
    let subtotal = posCart.reduce((sum, item) => sum + (item.quantity * item.sellPrice), 0);
    calculateCartTotals(subtotal);
  });

  // Global handler for removing items from cart
  window.removeFromPOSCart = function(index) {
    posCart.splice(index, 1);
    renderCart();
  };

  // Submit cart transaction
  btnCheckoutCart.addEventListener('click', async () => {
    if (posCart.length === 0) return;

    const discount = parseFloat(discountInput.value) || 0;
    const paymentType = paymentTypeSelect.value;
    const customerName = customerNameInput.value;
    const customerPhone = customerPhoneInput.value;

    if (paymentType === 'nasiya' && (!customerName || !customerName.trim())) {
      alert("Nasiya sotuv uchun mijoz ismini kiritish majburiy!");
      return;
    }
    if (paymentType === 'nasiya' && (!customerPhone || !customerPhone.trim())) {
      alert("Nasiya sotuv uchun mijoz telefon raqamini kiritish majburiy!");
      return;
    }

    btnCheckoutCart.disabled = true;
    btnCheckoutCart.textContent = 'Tranzaksiya bajarilmoqda...';

    try {
      const response = await fetch('/api/sales', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: posCart,
          discount,
          paymentType,
          customerName,
          customerPhone,
          usdRate: parseFloat(localStorage.getItem('usdRate') || '12800')
        })
      });

      if (response.ok) {
        const savedSale = await response.json();
        posCart = [];
        discountInput.value = 0;
        paymentTypeSelect.value = 'naqd';
        customerNameInput.value = '';
        customerPhoneInput.value = '';
        productSearchInput.value = '';
        saleProductSelectHidden.value = '';
        customerGroup.style.display = 'none';
        customerPhoneGroup.style.display = 'none';
        
        renderCart();
        await refreshData();
        
        // Open receipt print preview
        showReceipt(savedSale);
      } else {
        const err = await response.json();
        alert(err.error || 'Sotuvni yakunlab bo\'lmadi');
      }
    } catch (e) {
      console.error(e);
      alert('Tizim xatoligi yuz berdi');
    } finally {
      btnCheckoutCart.disabled = false;
      btnCheckoutCart.textContent = 'Sotuvni Yakunlash';
    }
  });
}

// Receipt Modal Handler
function showReceipt(sale) {
  const receiptModal = document.getElementById('receipt-modal');
  const receiptDate = document.getElementById('receipt-date');
  const receiptCustomer = document.getElementById('receipt-customer');
  const receiptCustomerPhone = document.getElementById('receipt-customer-phone');
  const receiptTbody = document.getElementById('receipt-items-tbody');
  const receiptSubtotal = document.getElementById('receipt-subtotal');
  const receiptDiscount = document.getElementById('receipt-discount');
  const receiptTotal = document.getElementById('receipt-total');
  const receiptPaymentType = document.getElementById('receipt-payment-type');
  
  const btnCloseReceipt = document.getElementById('btn-close-receipt');
  const btnCloseReceiptAction = document.getElementById('btn-close-receipt-action');
  const btnPrintReceiptAction = document.getElementById('btn-print-receipt-action');

  // Populate data
  receiptDate.textContent = `Sana: ${formatDate(sale.date)}`;
  
  // Load configured store name
  const storeName = localStorage.getItem('storeName') || 'QURILISH ERP';
  document.getElementById('receipt-store-name').textContent = storeName;
  
  if (sale.paymentType === 'nasiya') {
    receiptCustomer.style.display = 'block';
    receiptCustomer.textContent = `Mijoz: ${sale.customerName}`;
    if (sale.customerPhone) {
      receiptCustomerPhone.style.display = 'block';
      receiptCustomerPhone.textContent = `Tel: ${sale.customerPhone}`;
    } else {
      receiptCustomerPhone.style.display = 'none';
    }
    receiptPaymentType.textContent = 'Nasiya (Qarz)';
  } else {
    receiptCustomer.style.display = 'none';
    receiptCustomerPhone.style.display = 'none';
    receiptPaymentType.textContent = 'Naqd / Karta';
  }

  // Items
  receiptTbody.innerHTML = '';
  sale.items.forEach(item => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td style="padding: 4px 0;">${escapeHtml(item.productName)}</td>
      <td style="text-align: center; padding: 4px 0;">${item.quantity} ${item.unit}</td>
      <td style="text-align: right; padding: 4px 0;">${formatUZS(item.quantity * item.sellPrice)}</td>
    `;
    receiptTbody.appendChild(tr);
  });

  receiptSubtotal.textContent = formatUZS(sale.subtotal);
  receiptDiscount.textContent = formatUZS(sale.discount || 0);
  receiptTotal.textContent = formatUZS(sale.total);

  // Close event handlers
  const closeReceipt = () => {
    receiptModal.classList.remove('active');
  };
  btnCloseReceipt.onclick = closeReceipt;
  btnCloseReceiptAction.onclick = closeReceipt;

  // Print event handler
  btnPrintReceiptAction.onclick = () => {
    window.print();
  };

  // Share event handler
  const btnShareReceiptAction = document.getElementById('btn-share-receipt-action');
  if (btnShareReceiptAction) {
    btnShareReceiptAction.onclick = async () => {
      const storeName = document.getElementById('store-name-input')?.value || 'QURILISH ERP';
      let text = `🧾 CHEK: ${storeName.toUpperCase()}\n`;
      text += `📅 Sana: ${formatDate(sale.date)}\n`;
      if (sale.customerName) {
        text += `👤 Mijoz: ${sale.customerName}\n`;
      }
      if (sale.customerPhone) {
        text += `📞 Tel: ${sale.customerPhone}\n`;
      }
      text += `-------------------------\n`;
      sale.items.forEach(item => {
        text += `• ${item.productName}\n  ${item.quantity} ${item.unit || ''} x ${formatUZS(item.sellPrice)} = ${formatUZS(item.quantity * item.sellPrice)}\n`;
      });
      text += `-------------------------\n`;
      text += `Jami: ${formatUZS(sale.subtotal)}\n`;
      if (sale.discount) {
        text += `Chegirma: ${formatUZS(sale.discount)}\n`;
      }
      text += `To'lanadigan: ${formatUZS(sale.total)}\n`;
      text += `To'lov turi: ${sale.paymentType === 'nasiya' ? 'Nasiya (Qarz)' : 'Naqd / Karta'}\n`;
      text += `-------------------------\n`;
      text += `Xaridingiz uchun rahmat!`;

      if (navigator.share) {
        try {
          await navigator.share({
            title: `Chek - ${storeName}`,
            text: text
          });
        } catch (err) {
          console.log("Share cancelled or failed", err);
        }
      } else {
        try {
          await navigator.clipboard.writeText(text);
          alert("Chek matni buferga nusxalandi! Uni Telegram, SMS yoki boshqa ilovalar orqali yuborishingiz mumkin.");
        } catch (err) {
          alert("Nusxalashda xatolik yuz berdi.");
        }
      }
    };
  }

  receiptModal.classList.add('active');
  initIcons();
}

// 7. Qarz daftari (Debts ledger) logic
function renderDebts() {
  const tbody = document.getElementById('debts-tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  const activeDebts = sales.filter(s => s.paymentType === 'nasiya');

  if (activeDebts.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align: center; color: var(--text-secondary); padding: 32px;">Faol qarzlar yo'q.</td></tr>`;
    return;
  }

  activeDebts.forEach(s => {
    const tr = document.createElement('tr');
    
    let productDetails = "";
    if (s.items && s.items.length > 0) {
      productDetails = s.items.map(item => `${item.productName} (${item.quantity} ${item.unit})`).join(', ');
    } else {
      productDetails = `${s.productName || 'Mahsulot'} (${s.quantity || 0})`;
    }

    tr.innerHTML = `
      <td>${formatDate(s.date)}</td>
      <td><strong>${escapeHtml(s.customerName)}</strong></td>
      <td>${escapeHtml(s.customerPhone || '-')}</td>
      <td title="${escapeHtml(productDetails)}">${escapeHtml(productDetails.length > 40 ? productDetails.substring(0, 40) + '...' : productDetails)}</td>
      <td><strong style="color: var(--danger);">${formatUZS(s.total)}</strong></td>
      <td>
        <button class="btn btn-success btn-sm" onclick="payDebt('${s.id}')" style="padding: 4px 8px; font-size: 11px;">
          <i data-lucide="check" style="width: 14px; height: 14px;"></i>
          <span>Yopish</span>
        </button>
      </td>
    `;
    tbody.appendChild(tr);
  });

  initIcons();
}

window.payDebt = async function(id) {
  if (!confirm('Ushbu qarz to\'liq to\'langanligini tasdiqlaysizmi?')) return;
  try {
    const response = await fetch(`/api/sales/${id}/pay-debt`, {
      method: 'PUT'
    });
    if (response.ok) {
      await refreshData();
    } else {
      const err = await response.json();
      alert(err.error || 'Qarzni yopishda xatolik yuz berdi');
    }
  } catch (e) {
    console.error(e);
    alert('Aloqa xatosi');
  }
};

// 8. Excel/CSV Export logic
function setupExcelExport() {
  const btn = document.getElementById('btn-export-excel');
  if (!btn) return;

  btn.addEventListener('click', () => {
    if (products.length === 0) {
      alert('Eksport qilish uchun mahsulotlar mavjud emas.');
      return;
    }

    // CSV Header
    let csvContent = "Nomi,Kategoriya,Zaxira qoldig'i,O'lchov birligi,Sotib olingan narxi,Sotish narxi,Jami qiymati\n";

    // Row loop
    products.forEach(p => {
      const name = p.name.replace(/"/g, '""');
      const category = p.category.replace(/"/g, '""');
      const totalValue = (p.stock || 0) * (p.buyPrice || 0);

      csvContent += `"${name}","${category}",${p.stock},"${p.unit}",${p.buyPrice},${p.sellPrice},${totalValue}\n`;
    });

    // Add UTF-8 BOM to make Excel display Uzbek special characters like o' and g' correctly
    const blob = new Blob(["\uFEFF" + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    
    const dateStr = new Date().toISOString().split('T')[0];
    link.setAttribute("download", `Ombor_Qoldiq_${dateStr}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  });
}

function setupReportPrint() {
  const btn = document.getElementById('btn-print-report');
  if (!btn) return;

  btn.addEventListener('click', () => {
    const storeName = localStorage.getItem('storeName') || 'QURILISH ERP';
    const usdRate = localStorage.getItem('usdRate') || '12800';
    const dateStr = new Date().toLocaleDateString('uz-UZ', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });

    // Active Debts filter
    const activeDebts = sales.filter(s => s.paymentType === 'nasiya');

    // Build print HTML content
    const reportHtml = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>${storeName} - Moliyaviy Hisobot</title>
        <link href="https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;600;700&display=swap" rel="stylesheet">
        <style>
          * {
            box-sizing: border-box;
            margin: 0;
            padding: 0;
            font-family: 'Outfit', sans-serif;
          }
          body {
            color: #1e293b;
            padding: 40px;
            background-color: #fff;
          }
          .header {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            border-bottom: 2px solid #e2e8f0;
            padding-bottom: 20px;
            margin-bottom: 30px;
          }
          .header-left h1 {
            font-size: 24px;
            font-weight: 700;
            color: #0f172a;
          }
          .header-left p {
            font-size: 13px;
            color: #64748b;
            margin-top: 4px;
          }
          .header-right {
            text-align: right;
          }
          .header-right p {
            font-size: 13px;
            color: #64748b;
            line-height: 1.6;
          }
          .stats-grid {
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: 20px;
            margin-bottom: 40px;
          }
          .stat-card {
            border: 1px solid #e2e8f0;
            border-radius: 12px;
            padding: 20px;
            background-color: #f8fafc;
          }
          .stat-card .label {
            font-size: 12px;
            color: #64748b;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.5px;
          }
          .stat-card .value {
            font-size: 20px;
            font-weight: 700;
            color: #0f172a;
            margin-top: 6px;
          }
          h2 {
            font-size: 16px;
            font-weight: 700;
            margin-bottom: 16px;
            color: #0f172a;
            text-transform: uppercase;
            letter-spacing: 0.5px;
          }
          .section {
            margin-bottom: 40px;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            font-size: 13px;
            margin-bottom: 20px;
          }
          th {
            background-color: #f1f5f9;
            color: #475569;
            font-weight: 600;
            text-align: left;
            padding: 12px;
            border-bottom: 2px solid #cbd5e1;
          }
          td {
            padding: 12px;
            border-bottom: 1px solid #e2e8f0;
            color: #334155;
          }
          .badge {
            display: inline-block;
            padding: 4px 8px;
            border-radius: 6px;
            font-size: 11px;
            font-weight: 600;
          }
          .badge-danger {
            background-color: #fef2f2;
            color: #ef4444;
          }
          .badge-success {
            background-color: #f0fdf4;
            color: #22c55e;
          }
          .text-right {
            text-align: right;
          }
          .footer {
            margin-top: 60px;
            text-align: center;
            font-size: 11px;
            color: #94a3b8;
            border-top: 1px solid #e2e8f0;
            padding-top: 20px;
          }
          @media print {
            body {
              padding: 0;
            }
            .no-print {
              display: none;
            }
          }
        </style>
      </head>
      <body>
        <div style="display: flex; justify-content: flex-end; margin-bottom: 20px;" class="no-print">
          <button onclick="window.print()" style="padding: 10px 20px; background-color: #2563eb; color: white; border: none; border-radius: 6px; font-weight: 600; cursor: pointer;">Chop Etish / PDF saqlash</button>
        </div>
        <div class="header">
          <div class="header-left">
            <h1>${storeName}</h1>
            <p>Do'kon faoliyati va moliyaviy hisoboti</p>
          </div>
          <div class="header-right">
            <p><strong>Yaratilgan sana:</strong> ${dateStr}</p>
            <p><strong>Dollar kursi:</strong> 1 USD = ${Number(usdRate).toLocaleString('uz-UZ')} UZS</p>
          </div>
        </div>

        <div class="stats-grid">
          <div class="stat-card">
            <div class="label">Bugungi Sof Foyda</div>
            <div class="value" style="color: #22c55e;">+${formatUZS(stats.dailyProfit || 0)}</div>
          </div>
          <div class="stat-card">
            <div class="label">Shu Oydagi Sof Foyda</div>
            <div class="value" style="color: #2563eb;">+${formatUZS(stats.monthlyProfit || 0)}</div>
          </div>
          <div class="stat-card">
            <div class="label">Jami Sof Foyda</div>
            <div class="value">+${formatUZS(stats.totalProfit || 0)}</div>
          </div>
          <div class="stat-card">
            <div class="label">Jami Savdo Aylanmasi</div>
            <div class="value">${formatUZS(stats.totalRevenue || 0)}</div>
          </div>
          <div class="stat-card">
            <div class="label">Ombordagi Jami Qiymat (UZS)</div>
            <div class="value">${formatUZS(stats.totalStockValue || 0)}</div>
          </div>
          <div class="stat-card" style="border-color: #fecaca; background-color: #fff5f5;">
            <div class="label" style="color: #ef4444;">Faol Nasiyalar (Qarzlar)</div>
            <div class="value" style="color: #ef4444;">${formatUZS(stats.totalDebts || 0)}</div>
          </div>
        </div>

        <div class="section">
          <h2>Oxirgi sotuvlar tranzaksiyalari</h2>
          <table>
            <thead>
              <tr>
                <th>Sana</th>
                <th>Tafsilotlar</th>
                <th>To'lov turi</th>
                <th>Chegirma</th>
                <th>Jami</th>
                <th>Foyda</th>
              </tr>
            </thead>
            <tbody>
              ${sales.slice(-15).reverse().map(s => {
                const details = s.items ? s.items.map(i => `${i.productName} (${i.quantity} ${i.unit})`).join(', ') : '';
                return `
                  <tr>
                    <td>${formatDate(s.date)}</td>
                    <td><strong>${escapeHtml(details)}</strong></td>
                    <td><span class="badge ${s.paymentType === 'nasiya' ? 'badge-danger' : 'badge-success'}">${s.paymentType.toUpperCase()}</span></td>
                    <td>${formatUZS(s.discount || 0)}</td>
                    <td><strong>${formatUZS(s.total)}</strong></td>
                    <td style="color: ${s.profit >= 0 ? '#22c55e' : '#ef4444'}; font-weight: 600;">+${formatUZS(s.profit)}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>

        <div class="section">
          <h2>Faol Nasiyalar Daftari (Kutilayotgan to'lovlar)</h2>
          <table>
            <thead>
              <tr>
                <th>Sana</th>
                <th>Mijoz</th>
                <th>Telefon</th>
                <th>Mahsulotlar</th>
                <th>Umumiy Qarz</th>
              </tr>
            </thead>
            <tbody>
              ${activeDebts.length === 0 ? '<tr><td colspan="5" style="text-align: center; color: #94a3b8;">Faol qarzlar mavjud emas</td></tr>' : activeDebts.map(s => {
                const details = s.items ? s.items.map(i => `${i.productName} (${i.quantity} ${i.unit})`).join(', ') : '';
                return `
                  <tr>
                    <td>${formatDate(s.date)}</td>
                    <td><strong>${escapeHtml(s.customerName)}</strong></td>
                    <td>${escapeHtml(s.customerPhone)}</td>
                    <td>${escapeHtml(details)}</td>
                    <td style="color: #ef4444; font-weight: 700;">${formatUZS(s.total)}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>

        <div class="footer">
          <p>Tizim tomonidan avtomatlashtirilgan moliyaviy hisobot. Qurilish ERP + AI</p>
        </div>
      </body>
      </html>
    `;

    const printWindow = window.open('', '_blank');
    printWindow.document.write(reportHtml);
    printWindow.document.close();
  });
}


// Helpers
function escapeHtml(text) {
  const map = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
  };
  return String(text).replace(/[&<>"']/g, m => map[m]);
}

// --- AUTHENTICATION & LANDING SECTION LOGIC ---

function showLandingSection(sectionId) {
  const sections = document.querySelectorAll('#landing-container > .landing-section');
  sections.forEach(s => {
    s.style.display = 'none';
  });
  const activeSection = document.getElementById(sectionId);
  if (activeSection) {
    activeSection.style.display = 'block';
  }
}

function checkSession() {
  const currentUser = localStorage.getItem('currentUser');
  const erpContainer = document.getElementById('erp-container');
  const landingContainer = document.getElementById('landing-container');
  const trialExpiredModal = document.getElementById('trial-expired-modal');

  if (!currentUser) {
    if (erpContainer) erpContainer.style.display = 'none';
    if (landingContainer) landingContainer.style.display = '';
    if (trialExpiredModal) trialExpiredModal.style.display = 'none';
    
    if (checkIsMobileApp()) {
      showLandingSection('landing-register-view');
    } else {
      showLandingSection('landing-main-view');
    }
    return;
  }

  // Check backend session and trial status
  fetch('/api/auth/me')
    .then(res => {
      if (res.status === 402) {
        // Intercepted by global fetch
        return;
      }
      if (!res.ok) {
        logout();
        return;
      }
      return res.json();
    })
    .then(data => {
      if (!data) return;
      
      localStorage.setItem('currentUser', JSON.stringify(data.user));
      
      const desktopUsername = document.getElementById('desktop-username');
      if (desktopUsername) desktopUsername.textContent = data.user.storeName;
      
      const storeNameInput = document.getElementById('store-name-input');
      if (storeNameInput && !localStorage.getItem('storeName')) {
        storeNameInput.value = data.user.storeName;
        localStorage.setItem('storeName', data.user.storeName);
      }

      // Set Profile UI details
      const profileStoreName = document.getElementById('profile-store-name');
      const profileUsername = document.getElementById('profile-username');
      const profilePlanName = document.getElementById('profile-plan-name');
      const profileTrialRemaining = document.getElementById('profile-trial-remaining');
      const profileAvatarPlaceholder = document.getElementById('profile-avatar-placeholder');

      if (profileStoreName) profileStoreName.textContent = data.user.storeName;
      if (profileUsername) profileUsername.textContent = data.user.username;
      if (profilePlanName) {
        profilePlanName.textContent = data.user.isSubscribed ? "Premium VIP" : "Tekin Trial (7 kun)";
        profilePlanName.style.color = data.user.isSubscribed ? "var(--success)" : "var(--primary)";
      }
      if (profileTrialRemaining) {
        profileTrialRemaining.textContent = data.user.isSubscribed ? "Muddatsiz (Faol)" : `${data.trial.daysRemaining} kun qoldi`;
      }
      if (profileAvatarPlaceholder) {
        profileAvatarPlaceholder.textContent = data.user.storeName.charAt(0).toUpperCase();
      }

      if (landingContainer) landingContainer.style.display = 'none';
      if (erpContainer) erpContainer.style.display = '';
      if (trialExpiredModal) trialExpiredModal.style.display = 'none';

      // Load initial ERP data
      refreshData();
    })
    .catch(err => {
      console.error("Session verification failed", err);
      // Offline fallback: assume session is valid for now
      if (landingContainer) landingContainer.style.display = 'none';
      if (erpContainer) erpContainer.style.display = '';
      refreshData();
    });
}

function logout() {
  localStorage.removeItem('currentUser');
  const erpContainer = document.getElementById('erp-container');
  const landingContainer = document.getElementById('landing-container');
  const trialExpiredModal = document.getElementById('trial-expired-modal');

  if (erpContainer) erpContainer.style.display = 'none';
  if (landingContainer) landingContainer.style.display = '';
  if (trialExpiredModal) trialExpiredModal.style.display = 'none';

  if (checkIsMobileApp()) {
    showLandingSection('landing-register-view');
  } else {
    showLandingSection('landing-main-view');
  }
}

function setupAuth() {
  const btnNavLanding = document.getElementById('btn-nav-landing');
  const btnNavLogin = document.getElementById('btn-nav-login');
  const btnNavRegister = document.getElementById('btn-nav-register');
  const linkToRegister = document.getElementById('link-to-register');
  const linkToLogin = document.getElementById('link-to-login');

  const landingNavLinks = document.querySelectorAll('.landing-nav-link');
  landingNavLinks.forEach(link => {
    link.addEventListener('click', () => {
      showLandingSection('landing-main-view');
    });
  });

  if (btnNavLanding) {
    btnNavLanding.onclick = () => showLandingSection('landing-main-view');
  }
  if (btnNavLogin) {
    btnNavLogin.onclick = () => showLandingSection('landing-login-view');
  }
  if (btnNavRegister) {
    btnNavRegister.onclick = () => showLandingSection('landing-register-view');
  }
  if (linkToRegister) {
    linkToRegister.onclick = (e) => {
      e.preventDefault();
      showLandingSection('landing-register-view');
    };
  }
  if (linkToLogin) {
    linkToLogin.onclick = (e) => {
      e.preventDefault();
      showLandingSection('landing-login-view');
    };
  }

  // Hero buttons
  const heroStartBtns = document.querySelectorAll('.btn-hero-start');
  heroStartBtns.forEach(btn => {
    btn.onclick = () => showLandingSection('landing-register-view');
  });

  const heroDemoBtns = document.querySelectorAll('.btn-hero-demo');
  heroDemoBtns.forEach(btn => {
    btn.onclick = () => {
      const demoSec = document.getElementById('demo-section');
      if (demoSec) {
        demoSec.scrollIntoView({ behavior: 'smooth' });
      }
    };
  });

  // Logout actions
  const btnLogout = document.getElementById('btn-logout');
  if (btnLogout) {
    btnLogout.onclick = logout;
  }
  const mobileLogout = document.getElementById('mobile-logout');
  if (mobileLogout) {
    mobileLogout.onclick = logout;
  }
  const btnTrialLogout = document.getElementById('btn-trial-logout');
  if (btnTrialLogout) {
    btnTrialLogout.onclick = logout;
  }
  const btnProfileLogout = document.getElementById('btn-profile-logout');
  if (btnProfileLogout) {
    btnProfileLogout.onclick = logout;
  }

  // Login form
  const loginForm = document.getElementById('landing-login-form');
  if (loginForm) {
    loginForm.onsubmit = async (e) => {
      e.preventDefault();
      const username = document.getElementById('login-username').value;
      const password = document.getElementById('login-password').value;

      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password })
        });
        const data = await res.json();
        if (!res.ok) {
          alert(data.error || "Xatolik yuz berdi");
          return;
        }
        localStorage.setItem('currentUser', JSON.stringify(data.user));
        checkSession();
      } catch (err) {
        alert("Serverga ulanib bo'lmadi");
      }
    };
  }

  // Register form
  const registerForm = document.getElementById('landing-register-form');
  if (registerForm) {
    registerForm.onsubmit = async (e) => {
      e.preventDefault();
      const storeName = document.getElementById('register-storename').value;
      const username = document.getElementById('register-username').value;
      const password = document.getElementById('register-password').value;

      try {
        const res = await fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password, storeName })
        });
        const data = await res.json();
        if (!res.ok) {
          alert(data.error || "Ro'yxatdan o'tishda xatolik");
          return;
        }
        localStorage.setItem('currentUser', JSON.stringify(data.user));
        checkSession();
      } catch (err) {
        alert("Serverga ulanib bo'lmadi");
      }
    };
  }

  // Demo form
  const demoForm = document.getElementById('landing-demo-form');
  if (demoForm) {
    demoForm.onsubmit = async (e) => {
      e.preventDefault();
      const fullName = document.getElementById('demo-fullname').value;
      const phone = document.getElementById('demo-phone').value;
      const storeType = document.getElementById('demo-storetype').value;

      try {
        const res = await fetch('/api/auth/demo', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fullName, phone, storeType })
        });
        const data = await res.json();
        if (!res.ok) {
          alert(data.error || "So'rov yuborishda xatolik");
          return;
        }
        alert(data.message);
        demoForm.reset();
      } catch (err) {
        alert("Serverga ulanib bo'lmadi");
      }
    };
  }
}

// Landing page interactive steps
window.activateStep = function(stepNum) {
  const steps = document.querySelectorAll('.interactive-step-item');
  const previews = document.querySelectorAll('.step-preview-card');
  
  steps.forEach((step, idx) => {
    if (idx + 1 === stepNum) {
      step.classList.add('active');
    } else {
      step.classList.remove('active');
    }
  });

  previews.forEach((prev, idx) => {
    if (idx + 1 === stepNum) {
      prev.style.display = 'block';
    } else {
      prev.style.display = 'none';
    }
  });
};

// Landing page FAQ Toggle
window.toggleFaq = function(el) {
  const faqItem = el.parentElement;
  faqItem.classList.toggle('active');
};

// Back to Top button functionality
document.addEventListener('DOMContentLoaded', () => {
  const btnBackToTop = document.getElementById('btn-back-to-top');
  if (btnBackToTop) {
    window.addEventListener('scroll', () => {
      if (window.scrollY > 300) {
        btnBackToTop.classList.add('visible');
      } else {
        btnBackToTop.classList.remove('visible');
      }
    });

    btnBackToTop.addEventListener('click', () => {
      window.scrollTo({
        top: 0,
        behavior: 'smooth'
      });
    });
  }
});

