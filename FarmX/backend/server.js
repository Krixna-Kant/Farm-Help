require("dotenv").config();
const express = require("express");
const cors = require("cors");
const bodyParser = require("body-parser");
const { MongoClient } = require("mongodb");
const { spawn } = require("child_process");
const imageRoutes = require("./routes/imageRoutes");
const authRoutes = require("./routes/authRoutes");
const queryRoutes = require("./routes/queryRoutes");
const path = require("path");
const geminiRoutes = require("./routes/geminiRoutes");


const app = express();
const PORT = process.env.PORT || 5001;

// MongoDB Atlas Connection (from .env)
const mongoUrl = process.env.MONGO_URI;  // <-- use Atlas URI from .env
const mongoDbName = process.env.DB_NAME || "farmdatabase"; // optional fallback
const mongoClient = new MongoClient(mongoUrl, {
  useNewUrlParser: true,
  useUnifiedTopology: true,
});

async function connectMongoDB() {
  try {
    await mongoClient.connect();
    console.log("Connected to MongoDB Atlas");
    return mongoClient.db(mongoDbName);
  } catch (err) {
    console.error(" Could not connect to MongoDB Atlas:", err.message);
    process.exit(1);
  }
}

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(express.json());

// Routes
app.use("/api/auth", authRoutes);
app.use("/uploads", express.static(path.join(__dirname, "uploads")));
app.use("/api", queryRoutes);
app.use("/api/images", imageRoutes);

// Function to run Python script
function runPythonScript(scriptPath, args) {
  return new Promise((resolve, reject) => {
    const pythonProcess = spawn("python", [scriptPath, ...args]);
    let result = "";
    let error = "";

    pythonProcess.stdout.on("data", (data) => {
      result += data.toString();
    });

    pythonProcess.stderr.on("data", (data) => {
      error += data.toString();
    });

    pythonProcess.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(`Python exited with code ${code}: ${error}`));
      } else {
        try {
          const jsonResult = JSON.parse(result);
          resolve(jsonResult);
        } catch (e) {
          reject(new Error(`Failed to parse Python output: ${result}`));
        }
      }
    });
  });
}

// AI Query Route
app.post("/api/ai/query", async (req, res) => {
  try {
    const { text } = req.body;
    if (!text) return res.status(400).json({ error: "Query text is required" });

    const result = await runPythonScript(
      path.join(__dirname, "agents/orchestrator/run_orchestrator.py"),
      [text]
    );

    res.json(result);
  } catch (error) {
    console.error("Error processing query:", error);
    res.status(500).json({ error: error.message });
  }
});

// Root Route
app.get("/", (req, res) => {
  res.send(" FarmR.ai Backend is running with MongoDB Atlas");
});

// Start server after DB connection
connectMongoDB().then((db) => {
  app.locals.db = db;
  app.listen(PORT, () => {
    console.log(` Server running on port ${PORT}`);
  });
});
