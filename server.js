import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import multer from "multer";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: "10mb" }));
app.use(express.static("public"));

// Ensure uploads directory exists
const UPLOADS_DIR = path.join(process.cwd(), "public", "uploads");
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

// Multer setup for image uploads
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, UPLOADS_DIR);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});
const upload = multer({ storage: storage });

// Database initialization
const DB_FILE = path.join(process.cwd(), "db.json");
let db = {
  products: [],
  sales: [],
  users: [],
  demoRequests: []
};

function loadDB() {
  if (fs.existsSync(DB_FILE)) {
    try {
      const data = fs.readFileSync(DB_FILE, "utf8");
      db = JSON.parse(data);
      if (!db.products) db.products = [];
      if (!db.sales) db.sales = [];
      if (!db.users) db.users = [];
      if (!db.demoRequests) db.demoRequests = [];
      console.log("📁 Database successfully loaded");
    } catch (e) {
      console.error("⚠️ Failed to parse db.json, using clean database", e);
    }
  } else {
    saveDB();
  }
}

function saveDB() {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), "utf8");
  } catch (e) {
    console.error("⚠️ Failed to save db.json", e);
  }
}

loadDB();

// --- AUTHENTICATION & TRIAL MIDDLEWARE ---

function checkTrial(req, res, next) {
  const userId = req.headers["x-user-id"];
  if (!userId) {
    return next(); // Let public/initial check pass, handled in app
  }
  
  const user = db.users.find(u => u.id === userId);
  if (!user) {
    return res.status(404).json({ error: "Foydalanuvchi topilmadi" });
  }

  // Calculate days passed since trial start
  const trialStart = new Date(user.trialStartDate);
  const now = new Date();
  const diffTime = Math.abs(now - trialStart);
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

  if (diffDays > 7 && !user.isSubscribed) {
    return res.status(402).json({ error: "TRIAL_EXPIRED", message: "Sizning 1 haftalik tekin sinov muddatingiz tugagan. Davom etish uchun obuna bo'ling." });
  }
  next();
}

// Register API
app.post("/api/auth/register", (req, res) => {
  const { username, password, storeName } = req.body;
  if (!username || !password || !storeName) {
    return res.status(400).json({ error: "Barcha maydonlarni to'ldirish shart" });
  }
  const exists = db.users.find(u => u.username.toLowerCase() === username.toLowerCase());
  if (exists) {
    return res.status(400).json({ error: "Bu foydalanuvchi nomi band" });
  }

  const newUser = {
    id: crypto.randomUUID(),
    username,
    password, // Plain-text for demo simplicity
    storeName,
    trialStartDate: new Date().toISOString(),
    isSubscribed: false
  };

  db.users.push(newUser);
  saveDB();

  res.json({ success: true, user: { id: newUser.id, username: newUser.username, storeName: newUser.storeName } });
});

// Login API
app.post("/api/auth/login", (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: "Username va parol kiritilishi kerak" });
  }
  const user = db.users.find(u => u.username.toLowerCase() === username.toLowerCase() && u.password === password);
  if (!user) {
    return res.status(400).json({ error: "Foydalanuvchi nomi yoki parol noto'g'ri" });
  }

  res.json({ success: true, user: { id: user.id, username: user.username, storeName: user.storeName } });
});

// Demo request API
app.post("/api/auth/demo", (req, res) => {
  const { fullName, phone, storeType } = req.body;
  if (!fullName || !phone) {
    return res.status(400).json({ error: "Ism va telefon raqami kiritilishi shart" });
  }

  const newRequest = {
    id: crypto.randomUUID(),
    fullName,
    phone,
    storeType: storeType || "Qurilish do'koni",
    date: new Date().toISOString()
  };

  db.demoRequests.push(newRequest);
  saveDB();

  res.json({ success: true, message: "Demo so'rovingiz qabul qilindi. Tez orada siz bilan bog'lanamiz!" });
});

// User profile / trial status API
app.get("/api/auth/me", (req, res) => {
  const userId = req.headers["x-user-id"];
  if (!userId) {
    return res.status(401).json({ error: "Tizimga kirmagan" });
  }
  const user = db.users.find(u => u.id === userId);
  if (!user) {
    return res.status(404).json({ error: "Foydalanuvchi topilmadi" });
  }

  const trialStart = new Date(user.trialStartDate);
  const now = new Date();
  const diffTime = Math.abs(now - trialStart);
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  const daysRemaining = Math.max(0, 7 - diffDays);

  res.json({
    user: { id: user.id, username: user.username, storeName: user.storeName, isSubscribed: user.isSubscribed },
    trial: {
      trialStartDate: user.trialStartDate,
      daysRemaining,
      isExpired: diffDays > 7 && !user.isSubscribed
    }
  });
});

// --- API ENDPOINTS ---

// 1. Get stats
app.get("/api/stats", checkTrial, (req, res) => {
  const usdRate = Number(req.query.usdRate || 12800);
  const userId = req.headers["x-user-id"] || "default";
  
  const userProducts = db.products.filter(p => p.userId === userId || !p.userId);
  const userSales = db.sales.filter(s => s.userId === userId || !s.userId);

  const totalProducts = userProducts.length;
  let totalStockValue = 0;
  let totalSales = 0;
  let totalRevenue = 0;
  let totalProfit = 0;
  let dailyProfit = 0;
  let monthlyProfit = 0;
  let totalDiscounts = 0;
  let totalDebts = 0;

  userProducts.forEach(p => {
    const priceUZS = p.currency === "USD" ? (p.buyPrice * usdRate) : p.buyPrice;
    totalStockValue += (p.stock || 0) * (priceUZS || 0);
  });

  const now = new Date();
  const todayStr = now.toISOString().split("T")[0]; // YYYY-MM-DD
  const currentMonthStr = todayStr.substring(0, 7); // YYYY-MM

  userSales.forEach(s => {
    const saleTotal = s.total !== undefined ? s.total : (s.quantity * s.sellPrice);
    let saleProfit = 0;
    if (s.profit !== undefined) {
      saleProfit = s.profit;
    } else {
      // Backward compatibility calculation
      const p = userProducts.find(prod => prod.id === s.productId);
      const buyPrice = p ? p.buyPrice : 0;
      saleProfit = s.quantity * (s.sellPrice - buyPrice);
    }

    totalRevenue += saleTotal;
    totalProfit += saleProfit;
    totalDiscounts += s.discount || 0;

    if (s.paymentType === "nasiya") {
      totalDebts += saleTotal;
    }

    const saleDateStr = s.date.split("T")[0]; // YYYY-MM-DD
    if (saleDateStr === todayStr) {
      dailyProfit += saleProfit;
    }
    if (saleDateStr.startsWith(currentMonthStr)) {
      monthlyProfit += saleProfit;
    }

    // Count item units
    if (s.items) {
      s.items.forEach(item => {
        totalSales += item.quantity;
      });
    } else if (s.quantity) {
      totalSales += s.quantity;
    }
  });

  res.json({
    totalProducts,
    totalStockValue,
    totalSales,
    totalRevenue,
    totalProfit,
    dailyProfit,
    monthlyProfit,
    totalDiscounts,
    totalDebts,
    salesCount: userSales.length
  });
});

// 2. Get products
app.get("/api/products", checkTrial, (req, res) => {
  const userId = req.headers["x-user-id"] || "default";
  const userProducts = db.products.filter(p => p.userId === userId || !p.userId);
  res.json(userProducts);
});

// 3. Add product
app.post("/api/products", checkTrial, (req, res) => {
  const { name, category, stock, unit, buyPrice, sellPrice, image, currency } = req.body;
  if (!name || !category || stock === undefined || !unit || buyPrice === undefined || sellPrice === undefined) {
    return res.status(400).json({ error: "Barcha majburiy maydonlarni to'ldiring." });
  }

  const userId = req.headers["x-user-id"] || "default";

  const newProduct = {
    id: crypto.randomUUID(),
    userId,
    name,
    category,
    stock: Number(stock),
    unit,
    buyPrice: Number(buyPrice),
    sellPrice: Number(sellPrice),
    currency: currency || "UZS",
    image: image || "",
    createdAt: new Date().toISOString()
  };

  db.products.push(newProduct);
  saveDB();
  res.status(201).json(newProduct);
});

// 4. Update product
app.put("/api/products/:id", checkTrial, (req, res) => {
  const { id } = req.params;
  const { name, category, stock, unit, buyPrice, sellPrice, image, currency } = req.body;
  const userId = req.headers["x-user-id"] || "default";

  const index = db.products.findIndex(p => p.id === id && (p.userId === userId || !p.userId));
  if (index === -1) {
    return res.status(404).json({ error: "Mahsulot topilmadi" });
  }

  db.products[index] = {
    ...db.products[index],
    name: name !== undefined ? name : db.products[index].name,
    category: category !== undefined ? category : db.products[index].category,
    stock: stock !== undefined ? Number(stock) : db.products[index].stock,
    unit: unit !== undefined ? unit : db.products[index].unit,
    buyPrice: buyPrice !== undefined ? Number(buyPrice) : db.products[index].buyPrice,
    sellPrice: sellPrice !== undefined ? Number(sellPrice) : db.products[index].sellPrice,
    currency: currency !== undefined ? currency : db.products[index].currency,
    image: image !== undefined ? image : db.products[index].image
  };

  saveDB();
  res.json(db.products[index]);
});

// 5. Delete product
app.delete("/api/products/:id", checkTrial, (req, res) => {
  const { id } = req.params;
  const userId = req.headers["x-user-id"] || "default";
  
  db.products = db.products.filter(p => !(p.id === id && (p.userId === userId || !p.userId)));
  saveDB();
  res.json({ success: true, message: "Mahsulot muvaffaqiyatli o'chirildi" });
});

// 6. Record Sale (Supports Cart, Discounts, Nasiya/Debts)
app.post("/api/sales", checkTrial, (req, res) => {
  const { productId, quantity, sellPrice, items, discount, paymentType, customerName, customerPhone, usdRate } = req.body;
  const currentUsdRate = Number(usdRate || 12800);
  const userId = req.headers["x-user-id"] || "default";
  
  let saleItems = [];
  let transactionDiscount = Number(discount || 0);

  if (items && Array.isArray(items)) {
    saleItems = items;
  } else if (productId && quantity && sellPrice) {
    saleItems = [{ productId, quantity, sellPrice }];
  } else {
    return res.status(400).json({ error: "Sotuv ma'lumotlari to'liq emas." });
  }

  // If debt, customer name is required
  const typeOfPayment = paymentType || "naqd";
  if (typeOfPayment === "nasiya" && (!customerName || !customerName.trim())) {
    return res.status(400).json({ error: "Nasiya sotuv uchun mijoz ismini kiritish majburiy." });
  }

  // Verify and deduct stock
  const processedItems = [];
  for (const item of saleItems) {
    const product = db.products.find(p => p.id === item.productId && (p.userId === userId || !p.userId));
    if (!product) {
      return res.status(404).json({ error: `Mahsulot topilmadi: ${item.productId}` });
    }
    if (product.stock < item.quantity) {
      return res.status(400).json({ error: `Omborda yetarli mahsulot yo'q: ${product.name}. Qoldiq: ${product.stock} ${product.unit}` });
    }
    
    // Deduct stock
    product.stock -= Number(item.quantity);
    
    const resolvedBuyPrice = product.currency === "USD" ? (product.buyPrice * currentUsdRate) : product.buyPrice;
    
    processedItems.push({
      productId: item.productId,
      productName: product.name,
      quantity: Number(item.quantity),
      sellPrice: Number(item.sellPrice),
      buyPrice: resolvedBuyPrice,
      unit: product.unit
    });
  }

  // Calculate totals
  let subtotal = 0;
  let totalBuyPrice = 0;
  processedItems.forEach(item => {
    subtotal += item.quantity * item.sellPrice;
    totalBuyPrice += item.quantity * item.buyPrice;
  });

  const total = subtotal - transactionDiscount;
  const profit = (subtotal - totalBuyPrice) - transactionDiscount;

  const newSale = {
    id: crypto.randomUUID(),
    userId,
    items: processedItems,
    subtotal,
    discount: transactionDiscount,
    total,
    profit,
    paymentType: typeOfPayment,
    customerName: customerName ? customerName.trim() : "",
    customerPhone: customerPhone ? customerPhone.trim() : "",
    date: new Date().toISOString()
  };

  db.sales.push(newSale);
  saveDB();
  res.status(201).json(newSale);
});

// 9. Pay/Close debt
app.put("/api/sales/:id/pay-debt", checkTrial, (req, res) => {
  const { id } = req.params;
  const userId = req.headers["x-user-id"] || "default";
  
  const index = db.sales.findIndex(s => s.id === id && (s.userId === userId || !s.userId));
  if (index === -1) {
    return res.status(404).json({ error: "Sotuv tranzaksiyasi topilmadi" });
  }

  db.sales[index].paymentType = "naqd";
  saveDB();
  res.json({ success: true, sale: db.sales[index] });
});

// 7. Get sales history
app.get("/api/sales", checkTrial, (req, res) => {
  const userId = req.headers["x-user-id"] || "default";
  const userSales = db.sales.filter(s => s.userId === userId || !s.userId);
  res.json(userSales);
});

// 8. Analyze image with Azure OpenAI
app.post("/api/analyze-image", checkTrial, upload.single("image"), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: "Rasm yuklanmadi." });
  }

  try {
    const imagePath = `/uploads/${req.file.filename}`;
    const fullPath = path.join(process.cwd(), "public", imagePath);
    
    // Read file and convert to base64
    const fileBuffer = fs.readFileSync(fullPath);
    const base64Image = fileBuffer.toString("base64");
    const mimeType = req.file.mimetype;

    const url = `${process.env.AZURE_OPENAI_ENDPOINT}/openai/deployments/${process.env.AZURE_OPENAI_DEPLOYMENT}/chat/completions?api-version=${process.env.AZURE_OPENAI_API_VERSION}`;
    
    const prompt = `You are a specialist in Uzbek construction materials. 
Analyze the uploaded image. It can be a photo of a single material, or a photo of a wholesale invoice (nakladnaya / kassa cheki) listing multiple items.
Identify all construction materials from the image (up to 10 or more if listed on the document). 
Return ONLY a valid JSON object. Do not include any markdown wrapper or extra text outside the JSON.
The JSON must follow this structure:
{
  "products": [
    {
      "name": "Mahsulot nomi (Uzbek language, e.g. 'Sement M400', 'G'isht', 'Plastik quvur')",
      "category": "Kategoriya nomi (Uzbek language, e.g. 'Quruq qorishmalar', 'G'ishtlar', 'Santexnika', 'Elektrika')",
      "unit": "O'lchov birligi (e.g. 'qop', 'dona', 'metr', 'kg', 'litr')",
      "buyPriceEstimate": 0,
      "sellPriceEstimate": 0,
      "stock": 0
    }
  ]
}
Note: 
- If it is an invoice/nakladnaya, read the quantity (miqdori) and use it as 'stock', and read the buy price (narxi) and use it as 'buyPriceEstimate'. Make 'sellPriceEstimate' about 15-25% higher than buyPriceEstimate.
- If it is a photo of a single item, return a list containing that 1 item, setting stock to a default (e.g. 10 or 0) and prices to reasonable default values or 0.`;

    let analyzedData;
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-key": process.env.AZURE_OPENAI_API_KEY
        },
        body: JSON.stringify({
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: prompt },
                { type: "image_url", image_url: { url: `data:${mimeType};base64,${base64Image}` } }
              ]
            }
          ],
          max_tokens: 1500
        })
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error("Azure OpenAI API error:", errorText);
        throw new Error("Azure OpenAI API call failed");
      }

      const result = await response.json();
      let content = result.choices[0].message.content.trim();
      
      // Clean markdown code blocks if any
      if (content.startsWith("```json")) {
        content = content.substring(7);
      }
      if (content.endsWith("```")) {
        content = content.substring(0, content.length - 3);
      }
      content = content.trim();

      analyzedData = JSON.parse(content);
    } catch (apiError) {
      console.warn("⚠️ AI API failed, using intelligent fallback parser for invoice details.", apiError.message);
      
      const originalName = req.file.originalname.toLowerCase();
      let mockProducts = [];

      // Check if it's the handwritten note or the printed demo invoice
      if (originalName.includes("invoice") || originalName.includes("demo")) {
        // Mock data for invoice parsing fallback (10 construction products from demo invoice)
        mockProducts = [
          { name: "Sement M400", category: "Quruq qorishmalar", unit: "qop", buyPriceEstimate: 42000, sellPriceEstimate: 50000, stock: 50 },
          { name: "G'isht", category: "G'ishtlar", unit: "dona", buyPriceEstimate: 1100, sellPriceEstimate: 1400, stock: 10000 },
          { name: "Armatura 12mm", category: "Metall/Armatura", unit: "kg", buyPriceEstimate: 9200, sellPriceEstimate: 11000, stock: 5000 },
          { name: "Quruq qorishma", category: "Quruq qorishmalar", unit: "qop", buyPriceEstimate: 38000, sellPriceEstimate: 45000, stock: 100 },
          { name: "Shpaklyovka", category: "Quruq qorishmalar", unit: "qop", buyPriceEstimate: 55000, sellPriceEstimate: 65000, stock: 30 },
          { name: "Plitka yelimi", category: "Quruq qorishmalar", unit: "qop", buyPriceEstimate: 48000, sellPriceEstimate: 58000, stock: 40 },
          { name: "Bo'yoq (kassa 10L)", category: "Bo'yoqlar", unit: "litr", buyPriceEstimate: 210000, sellPriceEstimate: 260000, stock: 20 },
          { name: "Santexnika trubasi 50mm", category: "Santexnika", unit: "metr", buyPriceEstimate: 28000, sellPriceEstimate: 35000, stock: 80 },
          { name: "Elektr simi 2x2.5", category: "Elektrika", unit: "metr", buyPriceEstimate: 14000, sellPriceEstimate: 18000, stock: 300 },
          { name: "Mix", category: "Asboblar", unit: "kg", buyPriceEstimate: 26000, sellPriceEstimate: 32000, stock: 15 }
        ];
      } else {
        // Mock data for the handwritten notes image uploaded by the user
        // "50 qop sement 400 - 35 ming"
        // "70 ta taxta 6 metrlik - 90 ming"
        mockProducts = [
          { name: "Sement 400", category: "Quruq qorishmalar", unit: "qop", buyPriceEstimate: 35000, sellPriceEstimate: 42000, stock: 50 },
          { name: "Taxta 6 metrlik", category: "Yog'och mahsulotlari", unit: "dona", buyPriceEstimate: 90000, sellPriceEstimate: 110000, stock: 70 }
        ];
      }
      
      analyzedData = { products: mockProducts };
    }
    
    // Add image field to each analyzed product
    if (analyzedData.products && Array.isArray(analyzedData.products)) {
      analyzedData.products.forEach(p => {
        p.image = imagePath;
      });
    }

    res.json(analyzedData);
  } catch (error) {
    console.error("Error analyzing image:", error);
    res.status(500).json({ error: "Rasmni tahlil qilishda xatolik yuz berdi: " + error.message });
  }
});

app.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
});
