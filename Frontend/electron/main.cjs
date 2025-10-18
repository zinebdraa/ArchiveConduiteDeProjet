const { app, BrowserWindow } = require("electron");
const path = require("path");
const express = require("express");
const cors = require("cors");
const bcryptjs = require("bcryptjs");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const multer = require("multer");
const archiver = require("archiver");
const { pipeline } = require("@xenova/transformers");
const fs = require("fs");

const isDev = process.env.NODE_ENV === "development";

// Import your database
const db = require("./backend-modules/db.js");

let mainWindow;
let server;
let isServerStarted = false;
let isAppReady = false;

const JWT_SECRET =
  process.env.JWT_SECRET || "your-secret-key-change-this-in-production";

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const { app } = require("electron");
    const path = require("path");

    const uploadDir = path.join(app.getPath("userData"), "uploads");

    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }

    console.log("Upload directory:", uploadDir);
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    const ext = path.extname(file.originalname);
    cb(null, file.fieldname + "-" + uniqueSuffix + ext);
  },
});

const upload = multer({
  storage: storage,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowedTypes = [
      "pdf",
      "doc",
      "docx",
      "txt",
      "jpg",
      "jpeg",
      "png",
      "gif",
      "xls",
      "xlsx",
      "ppt",
      "pptx",
    ];
    const ext = path.extname(file.originalname).toLowerCase().substring(1);
    if (allowedTypes.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error(`File type .${ext} is not allowed`));
    }
  },
});

// Middleware to verify JWT token
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.split(" ")[1];

  if (!token) {
    return res.status(401).json({ error: "Access token required" });
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      return res.status(403).json({ error: "Invalid or expired token" });
    }
    req.user = user;
    next();
  });
};
const allowedDevOrigins = ["http://localhost:5173"];

function startIntegratedServer() {
  return new Promise((resolve, reject) => {
    if (isServerStarted) {
      resolve();
      return;
    }

    try {
      const expressApp = express();
      const PORT = 3001;

      expressApp.use(
        cors({
          origin: (origin, callback) => {
            if (!origin) return callback(null, true);

            if (allowedDevOrigins.includes(origin)) return callback(null, true);

            if (origin.includes("127.0.0.1") || origin.includes("localhost"))
              return callback(null, true);

            callback(new Error("Not allowed by CORS"));
          },
          credentials: true,
        })
      );
      expressApp.use(express.json({ limit: "50mb" }));
      expressApp.use(express.urlencoded({ limit: "50mb", extended: true }));

      expressApp.post("/api/auth/login", async (req, res) => {
        try {
          const { password } = req.body;

          if (!password) {
            return res.status(400).json({ error: "password is required" });
          }

          let user = db.prepare("SELECT * FROM users LIMIT 1").get();

          if (!user) {
            const saltRounds = 10;
            const hashedPassword = await bcryptjs.hash(password, saltRounds);

            const stmt = db.prepare(`
        INSERT INTO users (user_name, user_email, user_num, password)
        VALUES (?, ?, ?, ?)
      `);

            const result = stmt.run(
              "Administrator",
              "admin@duac.local",
              "0000000000",
              hashedPassword
            );

            // Get the newly created user
            user = db
              .prepare("SELECT * FROM users WHERE id_user = ?")
              .get(result.lastInsertRowid);

            // Create JWT token for the new user
            const token = jwt.sign(
              { userId: user.id_user, email: user.user_email },
              JWT_SECRET,
              { expiresIn: "24h" }
            );

            return res.status(201).json({
              message: "System set up successfully",
              token,
              userId: result.lastInsertRowid,
              user: {
                id: user.id_user,
                name: user.user_name,
                email: user.user_email,
                phone: user.user_num,
              },
            });
          }

          // User exists, verify password
          const isValidPassword = await bcryptjs.compare(
            password,
            user.password
          );

          if (!isValidPassword) {
            return res.status(401).json({ error: "Invalid credentials" });
          }

          // Create JWT token for existing user
          const token = jwt.sign(
            { userId: user.id_user, email: user.user_email },
            JWT_SECRET,
            { expiresIn: "24h" }
          );

          res.json({
            message: "Login successful",
            token,
            user: {
              id: user.id_user,
              name: user.user_name,
              email: user.user_email,
              phone: user.user_num,
            },
          });
        } catch (error) {
          console.error("Login error:", error);
          res.status(500).json({ error: "Internal server error" });
        }
      });

      // Update user profile (email or phone or username or password)
      expressApp.put(
        "/api/auth/profile",
        authenticateToken,
        async (req, res) => {
          try {
            const { user_name, user_email, user_num, password, new_password } =
              req.body;
            const userId = req.user.userId;

            if (!password) {
              return res
                .status(400)
                .json({ error: "Password required for profile updates" });
            }

            if (!user_name && !user_email && !user_num && !new_password) {
              return res.status(400).json({
                error:
                  "At least one field (username or email or phone) must be provided",
              });
            }

            const user = db
              .prepare("SELECT password FROM users WHERE id_user = ?")
              .get(userId);
            if (!user) {
              return res.status(404).json({ error: "User not found" });
            }

            const isValidPassword = await bcryptjs.compare(
              password,
              user.password
            );
            if (!isValidPassword) {
              return res.status(401).json({ error: "Invalid password" });
            }

            const updates = [];
            const values = [];

            if (user_name) {
              updates.push("user_name = ?");
              values.push(user_name);
            }

            if (user_email) {
              updates.push("user_email = ?");
              values.push(user_email);
            }

            if (user_num) {
              updates.push("user_num = ?");
              values.push(user_num);
            }

            if (new_password) {
              const hashedNewPassword = await bcryptjs.hash(new_password, 10);
              updates.push("password = ?");
              values.push(hashedNewPassword);
            }

            if (updates.length === 0) {
              return res
                .status(400)
                .json({ error: "No valid fields provided for update" });
            }

            values.push(userId);

            const updateQuery = `UPDATE users SET ${updates.join(
              ", "
            )} WHERE id_user = ?`;
            const result = db.prepare(updateQuery).run(...values);

            if (result.changes === 0) {
              return res.status(404).json({ error: "User not found" });
            }

            // Return updated user data
            const updatedUser = db
              .prepare(
                "SELECT id_user, user_name, user_email, user_num FROM users WHERE id_user = ?"
              )
              .get(userId);

            res.json({
              message: "Profile updated successfully",
              user: updatedUser,
              passwordChanged: !!new_password,
            });
          } catch (error) {
            console.error("Profile update error:", error);
            if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
              return res.status(400).json({ error: "Email already exists" });
            }
            res
              .status(500)
              .json({ error: "Server error during profile update" });
          }
        }
      );

      // ============ SERVICES ROUTES ============

      // Get  all SERVICES
      expressApp.get("/api/services", authenticateToken, (req, res) => {
        console.log("GET /api/services route hit");
        try {
          const services = db
            .prepare("SELECT * FROM services ORDER BY service_name")
            .all();
          res.json(services);
        } catch (error) {
          console.error("Error fetching services:", error);
          res.status(500).json({ error: "Failed to fetch services" });
        }
      });

      // Get a single service by ID
      expressApp.get("/api/services/:id", authenticateToken, (req, res) => {
        console.log("GET /api/services/:id route hit");
        try {
          const { id } = req.params;
          const service = db
            .prepare("SELECT * FROM services WHERE id_service = ?")
            .get(id);

          if (!service) {
            return res.status(404).json({ error: "Service not found" });
          }

          res.json(service);
        } catch (error) {
          console.error("Error fetching service:", error);
          res.status(500).json({ error: "Failed to fetch service" });
        }
      });

      // Create new service
      expressApp.post("/api/services/", authenticateToken, (req, res) => {
        console.log("POST /api/services route hit with body:", req.body);
        try {
          const { service_name, service_place, sDescription, sCreatedDate } =
            req.body;

          if (!service_name || !service_place || !sCreatedDate) {
            return res.status(400).json({
              error: "Service name, place and creation date are required",
            });
          }

          const insertService = db.prepare(`
      INSERT INTO services (service_name, service_place, sDescription, sCreatedDate)
      VALUES (?, ?, ?, ?)
    `);

          const result = insertService.run(
            service_name,
            service_place,
            sDescription || null,
            sCreatedDate
          );

          // Get the created service
          const newService = db
            .prepare("SELECT * FROM services WHERE id_service = ?")
            .get(result.lastInsertRowid);

          res.status(201).json({
            message: "Service created successfully",
            service: newService,
          });
        } catch (error) {
          console.error("Error creating service:", error);
          if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
            return res
              .status(400)
              .json({ error: "Service name or place already exists" });
          }
          res.status(500).json({ error: "Failed to create service" });
        }
      });

      // Update service
      expressApp.put("/api/services/:id", authenticateToken, (req, res) => {
        try {
          const { id } = req.params;
          const { service_name, service_place, sDescription, sCreatedDate } =
            req.body;

          if (
            !service_name &&
            !service_place &&
            sDescription &&
            sCreatedDate === undefined
          ) {
            return res.status(400).json({
              error: "At least one field must be provided for update",
            });
          }

          // Build update query dynamically
          const updates = [];
          const values = [];

          if (service_name) {
            updates.push("service_name = ?");
            values.push(service_name);
          }

          if (service_place) {
            updates.push("service_place = ?");
            values.push(service_place);
          }

          if (sDescription !== undefined) {
            updates.push("sDescription = ?");
            values.push(sDescription);
          }

          if (sCreatedDate !== undefined) {
            updates.push("sCreatedDate = ?");
            values.push(sCreatedDate);
          }

          values.push(id);

          const updateQuery = `UPDATE services SET ${updates.join(
            ", "
          )} WHERE id_service = ?`;
          const result = db.prepare(updateQuery).run(...values);

          if (result.changes === 0) {
            return res.status(404).json({ error: "Service not found" });
          }

          // Get updated service
          const updatedService = db
            .prepare("SELECT * FROM services WHERE id_service = ?")
            .get(id);

          res.json({
            message: "Service updated successfully",
            service: updatedService,
          });
        } catch (error) {
          console.error("Error updating service:", error);
          if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
            return res
              .status(400)
              .json({ error: "Service name or place already exists" });
          }
          res.status(500).json({ error: "Failed to update service" });
        }
      });

      expressApp.delete("/api/services/:id", authenticateToken, (req, res) => {
        try {
          const { id } = req.params;

          // Check if service exists
          const service = db
            .prepare("SELECT * FROM services WHERE id_service = ?")
            .get(id);
          if (!service) {
            return res.status(404).json({ error: "Service not found" });
          }

          // Delete service (cascade will handle related records)
          const result = db
            .prepare("DELETE FROM services WHERE id_service = ?")
            .run(id);

          if (result.changes === 0) {
            return res.status(404).json({ error: "Service not found" });
          }

          res.json({
            message: "Service deleted successfully",
            deletedService: service,
          });
        } catch (error) {
          console.error("Error deleting service:", error);
          res.status(500).json({ error: "Failed to delete service" });
        }
      });

      // Get all bureaus for a specific service
      expressApp.get(
        "/api/services/:id/bureaus",
        authenticateToken,
        (req, res) => {
          try {
            const { id } = req.params;

            // Check if service exists
            const service = db
              .prepare("SELECT * FROM services WHERE id_service = ?")
              .get(id);
            if (!service) {
              return res.status(404).json({ error: "Service not found" });
            }

            const bureaus = db
              .prepare(
                "SELECT * FROM bureaus WHERE service_id = ? ORDER BY bureau_name"
              )
              .all(id);

            res.json({
              service: service,
              bureaus: bureaus,
            });
          } catch (error) {
            console.error("Error fetching service bureaus:", error);
            res.status(500).json({ error: "Failed to fetch service bureaus" });
          }
        }
      );

      // ============ BUREAUS ROUTES ============

      // Get all bureaus
      expressApp.get("/api/bureaus/", authenticateToken, (req, res) => {
        try {
          const bureaus = db
            .prepare(
              ` 
      SELECT * FROM bureaus 
      ORDER BY bureau_name
    `
            )
            .all();

          res.json(bureaus);
        } catch (error) {
          console.error("Error fetching bureaus:", error);
          res.status(500).json({ error: "Failed to fetch bureaus" });
        }
      });

      // Get a single bureau by ID
      expressApp.get("/api/bureaus/:id", authenticateToken, (req, res) => {
        try {
          const { id } = req.params;
          const bureau = db
            .prepare(
              `
      SELECT b.*
      FROM bureaus b 
      WHERE b.id_bureau = ?
    `
            )
            .get(id);

          if (!bureau) {
            return res.status(404).json({ error: "Bureau not found" });
          }

          res.json(bureau);
        } catch (error) {
          console.error("Error fetching bureau:", error);
          res.status(500).json({ error: "Failed to fetch bureau" });
        }
      });

      // Create new bureau
      expressApp.post("/api/bureaus/", authenticateToken, (req, res) => {
        try {
          const {
            bureau_name,
            bureau_place,
            bDescription,
            service_name,
            bCreatedDate,
          } = req.body;

          if (!bureau_name || !bureau_place || !service_name || !bCreatedDate) {
            return res.status(400).json({
              error: "Bureau name, place, date and service name are required",
            });
          }

          // Find service by name to get the ID
          const service = db
            .prepare("SELECT * FROM services WHERE service_name = ?")
            .get(service_name);
          if (!service) {
            return res.status(400).json({ error: "Service not found" });
          }

          const insertBureau = db.prepare(`
      INSERT INTO bureaus (bureau_name, bureau_place, bDescription, service_id, bCreatedDate)
      VALUES (?, ?, ?, ?, ?)
    `);

          const result = insertBureau.run(
            bureau_name,
            bureau_place,
            bDescription || null,
            service.id_service,
            bCreatedDate
          );

          // Get the created bureau with service info
          const newBureau = db
            .prepare(
              `
      SELECT b.*, s.service_name 
      FROM bureaus b 
      JOIN services s ON b.service_id = s.id_service 
      WHERE b.id_bureau = ?
    `
            )
            .get(result.lastInsertRowid);

          res.status(201).json({
            message: "Bureau created successfully",
            bureau: newBureau,
          });
        } catch (error) {
          console.error("Error creating bureau:", error);
          if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
            return res
              .status(400)
              .json({ error: "Bureau name or place already exists" });
          }
          res.status(500).json({ error: "Failed to create bureau" });
        }
      });

      // Update bureau
      expressApp.put("/api/bureaus/:id", authenticateToken, (req, res) => {
        try {
          const { id } = req.params;
          const { bureau_name, bureau_place, bDescription, service_name } =
            req.body;

          if (
            !bureau_name &&
            !bureau_place &&
            bDescription === undefined &&
            !service_name
          ) {
            return res.status(400).json({
              error: "At least one field must be provided for update",
            });
          }

          let service_id = null;

          if (service_name) {
            const service = db
              .prepare("SELECT * FROM services WHERE service_name = ?")
              .get(service_name);
            if (!service) {
              return res.status(400).json({ error: "Service not found" });
            }
            service_id = service.id_service;
          }

          // Build update query dynamically
          const updates = [];
          const values = [];

          if (bureau_name) {
            updates.push("bureau_name = ?");
            values.push(bureau_name);
          }

          if (bureau_place) {
            updates.push("bureau_place = ?");
            values.push(bureau_place);
          }

          if (bDescription !== undefined) {
            updates.push("bDescription = ?");
            values.push(bDescription);
          }

          if (service_id) {
            updates.push("service_id = ?");
            values.push(service_id);
          }

          values.push(id);

          const updateQuery = `UPDATE bureaus SET ${updates.join(
            ", "
          )} WHERE id_bureau = ?`;
          const result = db.prepare(updateQuery).run(...values);

          if (result.changes === 0) {
            return res.status(404).json({ error: "Bureau not found" });
          }

          // Get updated bureau with service info
          const updatedBureau = db
            .prepare(
              `
      SELECT b.*, s.service_name 
      FROM bureaus b 
      JOIN services s ON b.service_id = s.id_service 
      WHERE b.id_bureau = ?
    `
            )
            .get(id);

          res.json({
            message: "Bureau updated successfully",
            bureau: updatedBureau,
          });
        } catch (error) {
          console.error("Error updating bureau:", error);
          if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
            return res
              .status(400)
              .json({ error: "Bureau name or place already exists" });
          }
          res.status(500).json({ error: "Failed to update bureau" });
        }
      });

      // Delete bureau
      expressApp.delete("/api/bureaus/:id", authenticateToken, (req, res) => {
        try {
          const { id } = req.params;

          // Get bureau info before deletion
          const bureau = db
            .prepare(
              `
      SELECT b.*
      FROM bureaus b  
      WHERE b.id_bureau = ?
    `
            )
            .get(id);

          if (!bureau) {
            return res.status(404).json({ error: "Bureau not found" });
          }

          // Delete bureau (cascade will handle related records)
          const result = db
            .prepare("DELETE FROM bureaus WHERE id_bureau = ?")
            .run(id);

          if (result.changes === 0) {
            return res.status(404).json({ error: "Bureau not found" });
          }

          res.json({
            message: "Bureau deleted successfully",
            deletedBureau: bureau,
          });
        } catch (error) {
          console.error("Error deleting bureau:", error);
          res.status(500).json({ error: "Failed to delete bureau" });
        }
      });

      // Get all chemises for a specific bureau
      expressApp.get(
        "/api/bureaus/:id/chemises",
        authenticateToken,
        (req, res) => {
          try {
            const { id } = req.params;

            // Check if bureau exists and get bureau info
            const bureau = db
              .prepare(
                `
      SELECT b.*, s.service_name 
      FROM bureaus b 
      JOIN services s ON b.id_service = s.id_service 
      WHERE b.id_bureau = ?
    `
              )
              .get(id);

            if (!bureau) {
              return res.status(404).json({ error: "Bureau not found" });
            }

            const chemises = db
              .prepare(
                "SELECT * FROM chemises WHERE bureau_id = ? ORDER BY chemise_name"
              )
              .all(id);

            res.json({
              bureau: bureau,
              chemises: chemises,
            });
          } catch (error) {
            console.error("Error fetching bureau chemises:", error);
            res.status(500).json({ error: "Failed to fetch bureau chemises" });
          }
        }
      );

      // ============ CHEMISES ROUTES ============

      // Get all chemises
      expressApp.get("/api/chemises/", authenticateToken, (req, res) => {
        try {
          const chemises = db
            .prepare(
              `
      SELECT c.*, b.bureau_name, s.service_name 
      FROM chemises c 
      JOIN bureaus b ON c.bureau_id = b.id_bureau 
      JOIN services s ON b.service_id = s.id_service 
      ORDER BY s.service_name, b.bureau_name, c.chemise_name
    `
            )
            .all();

          res.json(chemises);
        } catch (error) {
          console.error("Error fetching chemises:", error);
          res.status(500).json({ error: "Failed to fetch chemises" });
        }
      });

      // Get a single chemise by ID
      expressApp.get("/api/chemises/:id", authenticateToken, (req, res) => {
        try {
          const { id } = req.params;
          const chemise = db
            .prepare(
              `
      SELECT c.*
      FROM chemises c 
      WHERE c.id_chemise = ?
    `
            )
            .get(id);

          if (!chemise) {
            return res.status(404).json({ error: "Chemise not found" });
          }

          res.json(chemise);
        } catch (error) {
          console.error("Error fetching chemise:", error);
          res.status(500).json({ error: "Failed to fetch chemise" });
        }
      });

      // Create new chemise
      expressApp.post("/api/chemises/", authenticateToken, (req, res) => {
        try {
          const {
            chemise_name,
            chemise_place,
            cDescription,
            cCreatedDate,
            bureau_name,
          } = req.body;

          if (
            !chemise_name ||
            !chemise_place ||
            !cCreatedDate ||
            !bureau_name
          ) {
            return res.status(400).json({
              error: "Chemise name, place, date and bureau name are required",
            });
          }

          // Find bureau by name to get the ID
          const bureau = db
            .prepare("SELECT * FROM bureaus WHERE bureau_name = ?")
            .get(bureau_name);
          if (!bureau) {
            return res.status(400).json({ error: "Bureau not found" });
          }

          const insertChemise = db.prepare(`
      INSERT INTO chemises (chemise_name, chemise_place, cDescription, cCreatedDate, bureau_id)
      VALUES (?, ?, ?, ?, ?)
    `);

          const result = insertChemise.run(
            chemise_name,
            chemise_place,
            cDescription || null,
            cCreatedDate,
            bureau.id_bureau
          );

          // Get the created chemise with bureau and service info
          const newChemise = db
            .prepare(
              `
      SELECT c.*, b.bureau_name
      FROM chemises c
      JOIN bureaus b ON c.bureau_id = b.id_bureau
      WHERE c.id_chemise = ?
    `
            )
            .get(result.lastInsertRowid);

          res.status(201).json({
            message: "Chemise created successfully",
            chemise: newChemise,
          });
        } catch (error) {
          console.error("Error creating chemise:", error);
          if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
            return res
              .status(400)
              .json({ error: "Chemise place already exists" });
          }
          res.status(500).json({ error: "Failed to create chemise" });
        }
      });

      // Update chemise
      expressApp.put("/api/chemises/:id", authenticateToken, (req, res) => {
        try {
          const { id } = req.params;
          const { chemise_name, chemise_place, cDescription, cCreatedDate } =
            req.body;

          if (
            !chemise_name &&
            !chemise_place &&
            cDescription === undefined &&
            !cCreatedDate
          ) {
            return res.status(400).json({
              error: "At least one field must be provided for update",
            });
          }

          // Build update query dynamically
          const updates = [];
          const values = [];

          if (chemise_name) {
            updates.push("chemise_name = ?");
            values.push(chemise_name);
          }

          if (chemise_place) {
            updates.push("chemise_place = ?");
            values.push(chemise_place);
          }

          if (cDescription !== undefined) {
            updates.push("cDescription = ?");
            values.push(cDescription);
          }

          if (cCreatedDate !== undefined) {
            updates.push("cCreatedDate = ?");
            values.push(cCreatedDate);
          }

          values.push(id);

          const updateQuery = `UPDATE chemises SET ${updates.join(
            ", "
          )} WHERE id_chemise = ?`;
          const result = db.prepare(updateQuery).run(...values);

          if (result.changes === 0) {
            return res.status(404).json({ error: "Chemise not found" });
          }

          // Get updated chemise with bureau and service info
          const updatedChemise = db
            .prepare(
              `
      SELECT c.*
      FROM chemises c 
      WHERE c.id_chemise = ?
    `
            )
            .get(id);

          res.json({
            message: "Chemise updated successfully",
            chemise: updatedChemise,
          });
        } catch (error) {
          console.error("Error updating chemise:", error);
          if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
            return res
              .status(400)
              .json({ error: "Chemise place already exists" });
          }
          res.status(500).json({ error: "Failed to update chemise" });
        }
      });

      // Delete chemise
      expressApp.delete("/api/chemises/:id", authenticateToken, (req, res) => {
        try {
          const { id } = req.params;

          // Get chemise info before deletion
          const chemise = db
            .prepare(
              `
      SELECT c.*
      FROM chemises c 
      WHERE c.id_chemise = ?
    `
            )
            .get(id);

          if (!chemise) {
            return res.status(404).json({ error: "Chemise not found" });
          }

          // Delete chemise (cascade will handle related records)
          const result = db
            .prepare("DELETE FROM chemises WHERE id_chemise = ?")
            .run(id);

          if (result.changes === 0) {
            return res.status(404).json({ error: "Chemise not found" });
          }

          res.json({
            message: "Chemise deleted successfully",
            deletedChemise: chemise,
          });
        } catch (error) {
          console.error("Error deleting chemise:", error);
          res.status(500).json({ error: "Failed to delete chemise" });
        }
      });

      // Get all documents for a specific chemise
      expressApp.get(
        "/api/chemises/:id/documents",
        authenticateToken,
        (req, res) => {
          try {
            const { id } = req.params;

            // Check if chemise exists and get chemise info
            const chemise = db
              .prepare(
                `
      SELECT c.*
      FROM chemises c 
      WHERE c.id_chemise = ?
    `
              )
              .get(id);

            if (!chemise) {
              return res.status(404).json({ error: "Chemise not found" });
            }

            const documents = db
              .prepare(
                "SELECT * FROM documents WHERE chemise_id = ? ORDER BY document_titre"
              )
              .all(id);

            res.json({
              chemise: chemise,
              documents: documents,
            });
          } catch (error) {
            console.error("Error fetching chemise documents:", error);
            res
              .status(500)
              .json({ error: "Failed to fetch chemise documents" });
          }
        }
      );

      // Download chemise as a ZIP folder
      expressApp.get(
        "/api/chemises/:id/download",
        authenticateToken,
        (req, res) => {
          try {
            const { id } = req.params;

            // Get chemise info
            const chemise = db
              .prepare(
                `
      SELECT c.*
      FROM chemises c 
      WHERE c.id_chemise = ?
    `
              )
              .get(id);

            if (!chemise) {
              return res.status(404).json({ error: "Chemise not found" });
            }

            // Get all documents in this chemise
            const documents = db
              .prepare("SELECT * FROM documents WHERE chemise_id = ?")
              .all(id);

            if (documents.length === 0) {
              return res
                .status(404)
                .json({ error: "No documents found in this chemise" });
            }

            // Create ZIP archive
            const archive = archiver("zip", { zlib: { level: 9 } });
            const zipName = `${chemise.chemise_name.replace(
              /[^a-z0-9_\-\.]/gi,
              "_"
            )}_${Date.now()}.zip`;

            // Set response headers
            res.setHeader("Content-Type", "application/zip");
            res.setHeader(
              "Content-Disposition",
              `attachment; filename="${zipName}"`
            );

            // Handle archive errors
            archive.on("error", (err) => {
              console.error("Archive error:", err);
              if (!res.headersSent) {
                res.status(500).json({ error: "Failed to create archive" });
              }
            });

            // Pipe archive to response
            archive.pipe(res);

            // Add each document (from DB BLOBs) to archive
            documents.forEach((doc) => {
              const safeName = `${doc.document_name.replace(
                /[^a-z0-9_\-\.]/gi,
                "_"
              )}.${doc.document_type}`;
              archive.append(Buffer.from(doc.document_data), {
                name: safeName,
              });
            });

            // Add chemise info as a text file
            const chemiseInfo = `Chemise: ${chemise.chemise_name}
                                  Bureau: ${chemise.bureau_name}
                                  Service: ${chemise.service_name}
                                  Place: ${chemise.chemise_place}
                                  Created: ${chemise.cCreatedDate}
                                  Description: ${chemise.cDescription || "N/A"}

                                  Documents (${documents.length}):
  ${documents
    .map(
      (doc, i) =>
        `${i + 1}. ${doc.document_name} (${doc.document_type}) - ${
          doc.dCreatedDate
        }`
    )
    .join("\n")}`;

            archive.append(chemiseInfo, { name: "chemise_info.txt" });

            // Finalize archive
            archive.finalize();
          } catch (error) {
            console.error("Error downloading chemise:", error);
            if (!res.headersSent) {
              res.status(500).json({ error: "Failed to download chemise" });
            }
          }
        }
      );

      // ============ DOCUMENTS ROUTES ============

      // Get all documents
      expressApp.get("/api/documents/", authenticateToken, (req, res) => {
        try {
          const documents = db
            .prepare(
              `
      SELECT d.id_document, d.document_name, d.document_place, d.dCreatedDate, d.dDescription, d.document_type,
             c.chemise_name, b.bureau_name, s.service_name
      FROM documents d
      JOIN chemises c ON d.chemise_id = c.id_chemise
      JOIN bureaus b ON c.bureau_id = b.id_bureau
      JOIN services s ON b.service_id = s.id_service
      ORDER BY d.dCreatedDate DESC
    `
            )
            .all();

          res.json(documents);
        } catch (error) {
          console.error("Error fetching documents:", error);
          res.status(500).json({ error: "Failed to fetch documents" });
        }
      });

      // Get a single document by ID
      expressApp.get("/api/documents/:id", authenticateToken, (req, res) => {
        try {
          const { id } = req.params;
          const document = db
            .prepare(
              `
      SELECT d.*
      FROM documents d 
      WHERE d.id_document = ?
    `
            )
            .get(id);

          if (!document) {
            return res.status(404).json({ error: "document not found" });
          }

          res.json(document);
        } catch (error) {
          console.error("Error fetching document:", error);
          res.status(500).json({ error: "Failed to fetch document" });
        }
      });

      // Upload new document
      expressApp.post(
        "/api/documents/upload",
        authenticateToken,
        // upload.single("document"),
        (req, res, next) => {
          console.log("Upload request received:");
          console.log("Headers:", req.headers);
          console.log("Body keys:", Object.keys(req.body));
          upload.single("document")(req, res, (err) => {
            if (err instanceof multer.MulterError) {
              console.error("Multer error:", err);
              return res
                .status(400)
                .json({ error: `Upload error: ${err.message}` });
            } else if (err) {
              console.error("Upload error:", err);
              return res.status(400).json({ error: err.message });
            }
            next();
          });
        },
        async (req, res) => {
          try {
            const {
              document_name,
              document_place,
              dCreatedDate,
              dDescription,
              chemise_name,
            } = req.body;
            const file = req.file;
            if (!document_name) console.log("Missing document_name");
            if (!document_place) console.log("Missing document_place");
            if (!chemise_name) console.log("Missing chemise_name");
            if (!dCreatedDate) console.log("Missing dCreatedDate");
            if (!file) console.log("No file uploaded");
            if (
              !document_name ||
              !document_place ||
              !chemise_name ||
              !dCreatedDate
            ) {
              if (file) fs.unlinkSync(file.path);
              return res.status(400).json({ error: "All fields are required" });
            }

            if (!file)
              return res.status(400).json({ error: "No file uploaded" });

            const createdDate = new Date(dCreatedDate);
            if (isNaN(createdDate.getTime())) {
              fs.unlinkSync(file.path);
              return res.status(400).json({ error: "Invalid date format" });
            }

            const chemise = db
              .prepare("SELECT id_chemise FROM chemises WHERE chemise_name = ?")
              .get(chemise_name);
            if (!chemise) {
              fs.unlinkSync(file.path);
              return res
                .status(400)
                .json({ error: `Chemise '${chemise_name}' not found` });
            }

            const fileExtension = path
              .extname(file.originalname)
              .substring(1)
              .toLowerCase();

            const insert = db.prepare(`
      INSERT INTO documents (
        document_name, document_place, dCreatedDate, dDescription,
        chemise_id, document_type, document_data
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

            const result = insert.run(
              document_name,
              document_place,
              dCreatedDate,
              dDescription,
              chemise.id_chemise,
              fileExtension,
              fs.readFileSync(file.path)
            );

            fs.unlinkSync(file.path);

            const newDoc = db
              .prepare(
                `
      SELECT d.id_document, d.document_name, d.document_place, d.dCreatedDate, d.dDescription, d.document_type,
             c.chemise_name, b.bureau_name, s.service_name
      FROM documents d
      JOIN chemises c ON d.chemise_id = c.id_chemise
      JOIN bureaus b ON c.bureau_id = b.id_bureau
      JOIN services s ON b.service_id = s.id_service
      WHERE d.id_document = ?
    `
              )
              .get(result.lastInsertRowid);

            res.status(201).json({ success: true, document: newDoc });
          } catch (error) {
            console.error("Error uploading document:", error);
            if (req.file) fs.unlinkSync(req.file.path);
            res.status(500).json({ error: "Failed to upload document" });
          }
        }
      );

      // Update document
      expressApp.put("/api/documents/:id", authenticateToken, (req, res) => {
        try {
          const { id } = req.params;
          const {
            document_name,
            document_place,
            dCreatedDate,
            dDescription,
            chemise_id,
          } = req.body;

          if (
            !document_name &&
            !document_place &&
            !dCreatedDate &&
            !dDescription &&
            !chemise_id
          ) {
            return res
              .status(400)
              .json({ error: "Provide at least document_name or chemise_id" });
          }

          if (chemise_id) {
            const chemise = db
              .prepare("SELECT * FROM chemises WHERE id_chemise = ?")
              .get(chemise_id);
            if (!chemise)
              return res.status(400).json({ error: "Chemise not found" });
          }

          const updates = [];
          const values = [];

          if (document_name) {
            updates.push("document_name = ?");
            values.push(document_name);
          }
          if (document_place) {
            updates.push("document_place = ?");
            values.push(document_place);
          }
          if (dCreatedDate) {
            updates.push("dCreatedDate = ?");
            values.push(dCreatedDate);
          }
          if (dDescription !== undefined) {
            updates.push("dDescription = ?");
            values.push(dDescription);
          }
          if (chemise_id) {
            updates.push("chemise_id = ?");
            values.push(chemise_id);
          }
          values.push(id);

          const updateQuery = `UPDATE documents SET ${updates.join(
            ", "
          )} WHERE id_document = ?`;
          const result = db.prepare(updateQuery).run(...values);

          if (result.changes === 0)
            return res.status(404).json({ error: "Document not found" });

          const updated = db
            .prepare(
              `
      SELECT d.id_document, d.document_name, d.document_place, d.dCreatedDate, d.dDescription, d.document_type,
             c.chemise_name, b.bureau_name, s.service_name
      FROM documents d
      JOIN chemises c ON d.chemise_id = c.id_chemise
      JOIN bureaus b ON c.bureau_id = b.id_bureau
      JOIN services s ON b.service_id = s.id_service
      WHERE d.id_document = ?
    `
            )
            .get(id);

          res.json({
            message: "Document updated successfully",
            document: updated,
          });
        } catch (error) {
          console.error("Error updating document:", error);
          res.status(500).json({ error: "Failed to update document" });
        }
      });

      // Delete document
      expressApp.delete("/api/documents/:id", authenticateToken, (req, res) => {
        try {
          const { id } = req.params;
          const doc = db
            .prepare("SELECT * FROM documents WHERE id_document = ?")
            .get(id);
          if (!doc)
            return res.status(404).json({ error: "Document not found" });

          db.prepare("DELETE FROM documents WHERE id_document = ?").run(id);
          res.json({
            message: "Document deleted successfully",
            deletedDocument: doc,
          });
        } catch (error) {
          console.error("Error deleting document:", error);
          res.status(500).json({ error: "Failed to delete document" });
        }
      });

      // Download document
      expressApp.get(
        "/api/documents/:id/download",
        authenticateToken,
        (req, res) => {
          try {
            const { id } = req.params;
            const doc = db
              .prepare("SELECT * FROM documents WHERE id_document = ?")
              .get(id);
            if (!doc)
              return res.status(404).json({ error: "Document not found" });

            const mimeTypes = {
              pdf: "application/pdf",
              jpg: "image/jpeg",
              jpeg: "image/jpeg",
              png: "image/png",
              gif: "image/gif",
              txt: "text/plain",
              doc: "application/msword",
              docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
              xls: "application/vnd.ms-excel",
              xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
              ppt: "application/vnd.ms-powerpoint",
              pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
            };

            res.setHeader(
              "Content-Disposition",
              `attachment; filename="${doc.document_name}.${doc.document_type}"`
            );
            res.setHeader(
              "Content-Type",
              mimeTypes[doc.document_type] || "application/octet-stream"
            );

            res.send(doc.document_data);
            console.log(
              `Document [${doc.document_name}] is being downloaded...`
            );
          } catch (error) {
            console.error("Error downloading document:", error);
            res.status(500).json({ error: "Failed to download document" });
          }
        }
      );

      // View document inline
      expressApp.get(
        "/api/documents/:id/view",
        authenticateToken,
        (req, res) => {
          try {
            const { id } = req.params;
            const doc = db
              .prepare("SELECT * FROM documents WHERE id_document = ?")
              .get(id);
            if (!doc)
              return res.status(404).json({ error: "Document not found" });

            const mimeTypes = {
              pdf: "application/pdf",
              jpg: "image/jpeg",
              jpeg: "image/jpeg",
              png: "image/png",
              gif: "image/gif",
              txt: "text/plain",
              doc: "application/msword",
              docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
              xls: "application/vnd.ms-excel",
              xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
              ppt: "application/vnd.ms-powerpoint",
              pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
            };

            res.setHeader(
              "Content-Type",
              mimeTypes[doc.document_type] || "application/octet-stream"
            );
            res.setHeader(
              "Content-Disposition",
              `inline; filename="${doc.document_name}.${doc.document_type}"`
            );

            res.send(doc.document_data);
            console.log(
              `Document [${doc.document_name}] is being viewed inline...`
            );
          } catch (error) {
            console.error("Error viewing document:", error);
            res.status(500).json({ error: "Failed to view document" });
          }
        }
      );

      // ============ USER ROUTES ============

      // Get current user profile
      expressApp.get("/api/users/profile", authenticateToken, (req, res) => {
        try {
          const userId = req.user.userId;

          const user = db
            .prepare(
              "SELECT id_user, user_name, user_email, user_num FROM users WHERE id_user = ?"
            )
            .get(userId);

          if (!user) {
            return res.status(404).json({ error: "User not found" });
          }

          res.json(user);
        } catch (error) {
          console.error("Error fetching user profile:", error);
          res.status(500).json({ error: "Failed to fetch user profile" });
        }
      });

      // Forgot password (reset via email + phone number)
      expressApp.put("/api/users/forgot-password", async (req, res) => {
        try {
          const { user_email, user_num, new_password } = req.body;

          if (!user_email || !user_num || !new_password) {
            return res.status(400).json({
              error: "Email, phone number, and new password are required",
            });
          }

          const user = db
            .prepare(
              "SELECT id_user FROM users WHERE user_email = ? AND user_num = ?"
            )
            .get(user_email, user_num);

          if (!user) {
            return res.status(404).json({
              error: "No user found with the provided email and phone number",
            });
          }

          const hashedNewPassword = await bcryptjs.hash(new_password, 10);

          const result = db
            .prepare("UPDATE users SET password = ? WHERE id_user = ?")
            .run(hashedNewPassword, user.id_user);

          if (result.changes === 0) {
            return res.status(500).json({ error: "Failed to reset password" });
          }

          res.json({ message: "Password reset successfully" });
        } catch (error) {
          console.error("Forgot password error:", error);
          res.status(500).json({ error: "Server error during password reset" });
        }
      });

      // ============ SEARCH ROUTES ============

      // Global search
      expressApp.get("/api/search", authenticateToken, (req, res) => {
        try {
          const { q: query } = req.query;

          if (!query) {
            return res.status(400).json({ error: "Search query is required" });
          }

          const searchPattern = `%${query}%`;

          const results = {
            services: db
              .prepare(
                `
              SELECT *, 'service' as type FROM services 
              WHERE service_name LIKE ? OR sDescription LIKE ?
            `
              )
              .all(searchPattern, searchPattern),

            bureaus: db
              .prepare(
                `
              SELECT b.*, s.service_name, 'bureau' as type 
              FROM bureaus b 
              JOIN services s ON b.service_id = s.id_service
              WHERE b.bureau_name LIKE ? OR b.bDescription LIKE ?
            `
              )
              .all(searchPattern, searchPattern),

            chemises: db
              .prepare(
                `
              SELECT c.*, b.bureau_name, s.service_name, 'chemise' as type
              FROM chemises c 
              JOIN bureaus b ON c.bureau_id = b.id_bureau
              JOIN services s ON b.service_id = s.id_service
              WHERE c.chemise_name LIKE ? OR c.cDescription LIKE ?
            `
              )
              .all(searchPattern, searchPattern),

            documents: db
              .prepare(
                `
              SELECT d.id_document, d.document_name, d.document_place, d.dDescription, 
                     d.dCreatedDate, d.document_type, d.chemise_id,
                     c.chemise_name, b.bureau_name, s.service_name, 'document' as type
              FROM documents d 
              JOIN chemises c ON d.chemise_id = c.id_chemise
              JOIN bureaus b ON c.bureau_id = b.id_bureau
              JOIN services s ON b.service_id = s.id_service
              WHERE d.document_name LIKE ? OR d.dDescription LIKE ?
            `
              )
              .all(searchPattern, searchPattern),
          };

          res.json(results);
        } catch (error) {
          console.error("Error performing search:", error);
          res.status(500).json({ error: "Internal server error" });
        }
      });

      // ============ SMART SEARCH ROUTES START ============
      //        let embedder = null;

      // // Load model once
      // (async () => {
      //   console.log("Loading embedding model...");
      //   embedder = await pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2");
      //   console.log("Model loaded ");
      // })();

      // async function getEmbedding(text) {
      //   const output = await embedder(text, { pooling: "mean", normalize: true });
      //   return output.data;
      // }

      // function cosineSimilarity(a, b) {
      //   const dot = a.reduce((sum, val, i) => sum + val * b[i], 0);
      //   const magA = Math.sqrt(a.reduce((sum, val) => sum + val * val, 0));
      //   const magB = Math.sqrt(b.reduce((sum, val) => sum + val * val, 0));
      //   return dot / (magA * magB);
      // }

      // expressApp.post("/", async (req, res) => {
      //   const { query } = req.body;
      //   if (!query) return res.status(400).json({ error: "Query is required" });

      //   try {
      //     const queryEmbedding = await getEmbedding(query);

      //     const rows = db.prepare("SELECT id, title, description FROM documents").all();
      //     const results = [];

      //     for (const row of rows) {
      //       const docEmbedding = await getEmbedding(row.description);
      //       const score = cosineSimilarity(queryEmbedding, docEmbedding);
      //       results.push({ ...row, score });
      //     }

      //     results.sort((a, b) => b.score - a.score);
      //     res.json(results.slice(0, 5));
      //   } catch (err) {
      //     console.error("Error during search:", err);
      //     res.status(500).json({ error: "Internal server error" });
      //   }
      // });
      // Add this to your main.js file after the existing search route

      //     // ============ SMART SEARCH IMPLEMENTATION ============

      //     let embedder = null;
      //     let modelLoading = false;
      //     let modelReady = false;

      //     // Load embedding model on startup
      //     async function loadEmbeddingModel() {
      //       if (modelReady || modelLoading) return;

      //       modelLoading = true;
      //       try {
      //         console.log("Loading embedding model...");
      //         const { pipeline } = require("@xenova/transformers");
      //         embedder = await pipeline(
      //           "feature-extraction",
      //           "Xenova/all-MiniLM-L6-v2"
      //         );
      //         modelReady = true;
      //         modelLoading = false;
      //         console.log("Embedding model loaded successfully");
      //       } catch (error) {
      //         console.error("Error loading embedding model:", error);
      //         modelLoading = false;
      //         throw error;
      //       }
      //     }

      //     // Get text embedding
      //     async function getEmbedding(text) {
      //       if (!modelReady) {
      //         await loadEmbeddingModel();
      //       }
      //       const output = await embedder(text, {
      //         pooling: "mean",
      //         normalize: true,
      //       });
      //       return Array.from(output.data);
      //     }

      //     // Calculate cosine similarity
      //     function cosineSimilarity(a, b) {
      //       if (a.length !== b.length) return 0;
      //       const dot = a.reduce((sum, val, i) => sum + val * b[i], 0);
      //       const magA = Math.sqrt(a.reduce((sum, val) => sum + val * val, 0));
      //       const magB = Math.sqrt(b.reduce((sum, val) => sum + val * val, 0));
      //       return dot / (magA * magB);
      //     }

      //     // Parse natural language queries
      //     function parseQuery(query) {
      //       const lowercaseQuery = query.toLowerCase();
      //       const result = {
      //         searchText: query,
      //         dateFilter: null,
      //         fileTypeFilter: null,
      //       };

      //       // Extract date ranges
      //       const monthPatterns = [
      //         { pattern: /(\d+)\s*months?/i, multiplier: 1 },
      //         { pattern: /(\d+)\s*years?/i, multiplier: 12 },
      //       ];

      //       for (const { pattern, multiplier } of monthPatterns) {
      //         const match = lowercaseQuery.match(pattern);
      //         if (match) {
      //           const value = parseInt(match[1]);
      //           const monthsAgo = value * multiplier;
      //           const startDate = new Date();
      //           startDate.setMonth(startDate.getMonth() - monthsAgo);
      //           result.dateFilter = {
      //             startDate: startDate.toISOString().split("T")[0],
      //             endDate: new Date().toISOString().split("T")[0],
      //           };
      //           // Remove date part from search text
      //           result.searchText = query.replace(pattern, "").trim();
      //         }
      //       }

      //       // Extract specific dates
      //       const dateMatch = lowercaseQuery.match(/(\d{4})-(\d{2})-(\d{2})/);
      //       if (dateMatch) {
      //         result.dateFilter = {
      //           startDate: dateMatch[0],
      //           endDate: dateMatch[0],
      //         };
      //         result.searchText = query.replace(dateMatch[0], "").trim();
      //       }

      //       // Extract year
      //       const yearMatch = lowercaseQuery.match(/year\s+(\d{4})|(\d{4})/);
      //       if (yearMatch) {
      //         const year = yearMatch[1] || yearMatch[2];
      //         result.dateFilter = {
      //           startDate: `${year}-01-01`,
      //           endDate: `${year}-12-31`,
      //         };
      //         result.searchText = query.replace(yearMatch[0], "").trim();
      //       }

      //       // Extract file types
      //       const fileTypes = [
      //         "pdf",
      //         "doc",
      //         "docx",
      //         "xlsx",
      //         "xls",
      //         "txt",
      //         "png",
      //         "jpg",
      //         "jpeg",
      //         "ppt",
      //         "pptx",
      //       ];
      //       for (const type of fileTypes) {
      //         const regex = new RegExp(`\\b${type}\\b`, "i");
      //         if (regex.test(lowercaseQuery)) {
      //           result.fileTypeFilter = type;
      //           result.searchText = result.searchText.replace(regex, "").trim();
      //         }
      //       }

      //       // Clean up search text
      //       result.searchText = result.searchText
      //         .replace(/\s+/g, " ")
      //         .replace(/^(in|from|with|for|about)\s+/i, "")
      //         .trim();

      //       return result;
      //     }

      //     // Smart Search Endpoint
      //     expressApp.post(
      //       "/api/smart-search",
      //       authenticateToken,
      //       async (req, res) => {
      //         try {
      //           const { query } = req.body;

      //           if (!query || query.trim() === "") {
      //             return res.status(400).json({ error: "Query is required" });
      //           }

      //           console.log("Smart search query:", query);

      //           // Parse the query
      //           const parsedQuery = parseQuery(query);
      //           console.log("Parsed query:", parsedQuery);

      //           // Get all documents with their metadata
      //           let documentsQuery = `
      //     SELECT
      //       d.id_document,
      //       d.document_name,
      //       d.document_place,
      //       d.dCreatedDate,
      //       d.dDescription,
      //       d.document_type,
      //       d.chemise_id,
      //       c.chemise_name,
      //       b.bureau_name,
      //       s.service_name
      //     FROM documents d
      //     JOIN chemises c ON d.chemise_id = c.id_chemise
      //     JOIN bureaus b ON c.bureau_id = b.id_bureau
      //     JOIN services s ON b.service_id = s.id_service
      //     WHERE 1=1
      //   `;

      //           const params = [];

      //           // Apply date filter
      //           if (parsedQuery.dateFilter) {
      //             documentsQuery += ` AND d.dCreatedDate BETWEEN ? AND ?`;
      //             params.push(
      //               parsedQuery.dateFilter.startDate,
      //               parsedQuery.dateFilter.endDate
      //             );
      //           }

      //           // Apply file type filter
      //           if (parsedQuery.fileTypeFilter) {
      //             documentsQuery += ` AND d.document_type = ?`;
      //             params.push(parsedQuery.fileTypeFilter);
      //           }

      //           const documents = db.prepare(documentsQuery).all(...params);

      //           if (documents.length === 0) {
      //             return res.json([]);
      //           }

      //           // If search text is empty after parsing, return filtered results
      //           if (!parsedQuery.searchText || parsedQuery.searchText.length < 2) {
      //             return res.json(
      //               documents.map((doc) => ({
      //                 ...doc,
      //                 score: 1.0,
      //                 type: "document",
      //               }))
      //             );
      //           }

      //           // Get query embedding
      //           const queryEmbedding = await getEmbedding(parsedQuery.searchText);

      //           // Calculate similarity for each document
      //           const results = [];
      //           for (const doc of documents) {
      //             // Combine all text fields for better matching
      //             const docText = [
      //               doc.document_name || "",
      //               doc.document_place || "",
      //               doc.dCreatedDate || "",
      //               doc.dDescription || "",
      //               doc.chemise_name || "",
      //               doc.bureau_name || "",
      //               doc.service_name || "",
      //             ]
      //               .join(" ")
      //               .toLowerCase();

      //             // Calculate embedding similarity
      //             const docEmbedding = await getEmbedding(docText);
      //             const semanticScore = cosineSimilarity(
      //               queryEmbedding,
      //               docEmbedding
      //             );

      //             // Calculate keyword match score (for backup)
      //             const keywords = parsedQuery.searchText
      //               .toLowerCase()
      //               .split(/\s+/);
      //             const keywordMatches = keywords.filter((kw) =>
      //               docText.includes(kw)
      //             ).length;
      //             const keywordScore =
      //               keywords.length > 0 ? keywordMatches / keywords.length : 0;

      //             // Combine scores (weighted)
      //             const finalScore = semanticScore * 0.7 + keywordScore * 0.3;
      // //             let finalScore = semanticScore * 0.6 + keywordScore * 0.4;
      // //             // Boost metadata exact matches
      // // const q = parsedQuery.searchText.toLowerCase();
      // // if (doc.document_place?.toLowerCase().includes(q)) finalScore += 0.25;
      // // if (doc.document_name?.toLowerCase().includes(q)) finalScore += 0.2;
      // // if (doc.bureau_name?.toLowerCase().includes(q)) finalScore += 0.15;
      // // if (doc.chemise_name?.toLowerCase().includes(q)) finalScore += 0.1;

      // // if (finalScore > 1) finalScore = 1;

      // // // Normalize for nicer percentage
      // // const normalizedScore = Math.max(0, Math.min((finalScore - 0.3) / 0.7, 1));

      //             results.push({
      //               ...doc,
      //                score: finalScore,
      //               // score: normalizedScore ,
      //               type: "document",
      //             });
      //           }

      //           // Sort by score and return top results
      //           results.sort((a, b) => b.score - a.score);

      //           // Filter results with score > 0.3 (threshold)
      //           const filteredResults = results.filter((r) => r.score > 0.3);

      //           console.log(
      //             `Found ${filteredResults.length} results with score > 0.3`
      //           );

      //           res.json(filteredResults);
      //         } catch (error) {
      //           console.error("Error in smart search:", error);
      //           res.status(500).json({
      //             error: "Smart search failed",
      //             details: error.message,
      //           });
      //         }
      //       }
      //     );

      //     // Check if model is ready
      //     expressApp.get(
      //       "/api/smart-search/status",
      //       authenticateToken,
      //       (req, res) => {
      //         res.json({
      //           ready: modelReady,
      //           loading: modelLoading,
      //         });
      //       }
      //     );

      //     // Initialize model on server start
      //     loadEmbeddingModel().catch((err) => {
      //       console.error("Failed to load model on startup:", err);
      //     });

      //     // ============ SMART SEARCH ROUTES END ============

      // ============ IMPROVED SMART SEARCH IMPLEMENTATION ============

      let embedder = null;
      let modelLoading = false;
      let modelReady = false;

      // Improved text cleaning for French documents
      function cleanText(text) {
        if (!text) return "";
        return text
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "") // Remove accents
          .toLowerCase()
          .replace(/[^\w\sàâäèéêëîïôöùûüÿç]/g, " ") // Keep French letters
          .replace(/\s+/g, " ")
          .trim();
      }

      // Load embedding model (keep your existing function)
      async function loadEmbeddingModel() {
        if (modelReady || modelLoading) return;
        modelLoading = true;
        try {
          console.log("Loading embedding model...");
          const { pipeline } = require("@xenova/transformers");
          embedder = await pipeline(
            "feature-extraction",
            "Xenova/all-MiniLM-L6-v2"
          );
          modelReady = true;
          modelLoading = false;
          console.log("Embedding model loaded successfully");
        } catch (error) {
          console.error("Error loading embedding model:", error);
          modelLoading = false;
          throw error;
        }
      }

      // Get text embedding
      async function getEmbedding(text) {
        if (!modelReady) {
          await loadEmbeddingModel();
        }
        const output = await embedder(text, {
          pooling: "mean",
          normalize: true,
        });
        return Array.from(output.data);
      }

      // Calculate cosine similarity
      function cosineSimilarity(a, b) {
        if (a.length !== b.length) return 0;
        const dot = a.reduce((sum, val, i) => sum + val * b[i], 0);
        const magA = Math.sqrt(a.reduce((sum, val) => sum + val * val, 0));
        const magB = Math.sqrt(b.reduce((sum, val) => sum + val * val, 0));
        return magA && magB ? dot / (magA * magB) : 0;
      }

      // Improved query parsing
      function parseQuery(query) {
        const lowercaseQuery = query.toLowerCase();
        const result = {
          // searchText: query,
          // dateFilter: null,
          // fileTypeFilter: null,
          // exactMatches: [],
          searchText: query,
          dateFilter: null,
          fileTypeFilter: null,
          exactMatches: [],
          archivalFilters: {
            rayonnage: null,
            boite: null,
            chemise: null,
            doc: null,
          },
        };

        // Extract archival references (rayonnage, boite, chemise, doc)
        const rayonnageMatch = lowercaseQuery.match(/rayonnage\s*(\d+)/i);
        if (rayonnageMatch) {
          result.archivalFilters.rayonnage = parseInt(rayonnageMatch[1]);
          result.searchText = result.searchText
            .replace(rayonnageMatch[0], "")
            .trim();
        }

        const boiteMatch = lowercaseQuery.match(/boite\s*(\d+)/i);
        if (boiteMatch) {
          result.archivalFilters.boite = parseInt(boiteMatch[1]);
          result.searchText = result.searchText
            .replace(boiteMatch[0], "")
            .trim();
        }

        const chemiseMatch = lowercaseQuery.match(/chemise\s*(\d+)/i);
        if (chemiseMatch) {
          result.archivalFilters.chemise = parseInt(chemiseMatch[1]);
          result.searchText = result.searchText
            .replace(chemiseMatch[0], "")
            .trim();
        }

        const docMatch = lowercaseQuery.match(/doc\s*(\d+)/i);
        if (docMatch) {
          result.archivalFilters.doc = parseInt(docMatch[1]);
          result.searchText = result.searchText.replace(docMatch[0], "").trim();
        }

        // Also look for patterns like "rayonnage 5 boite 1" without the words
        const numbers = query.match(/\b(\d+)\b/g);
        if (numbers && numbers.length >= 2) {
          // If we have multiple numbers and archival terms were mentioned, use them
          if (
            lowercaseQuery.includes("rayonnage") ||
            lowercaseQuery.includes("boite") ||
            lowercaseQuery.includes("chemise") ||
            lowercaseQuery.includes("doc")
          ) {
            // The numbers will be captured by the regex patterns above
          }
        }

        // Extract exact phrases (keep for exact matching)
        const phraseMatches = query.match(/"([^"]+)"/g);
        if (phraseMatches) {
          result.exactMatches = phraseMatches.map((phrase) =>
            phrase.replace(/"/g, "").toLowerCase()
          );
          result.searchText = result.searchText
            .replace(/"([^"]+)"/g, "")
            .trim();
        }

        // Extract date ranges (your existing code is good)
        const monthPatterns = [
          { pattern: /(\d+)\s*months?/i, multiplier: 1 },
          { pattern: /(\d+)\s*years?/i, multiplier: 12 },
        ];

        for (const { pattern, multiplier } of monthPatterns) {
          const match = lowercaseQuery.match(pattern);
          if (match) {
            const value = parseInt(match[1]);
            const monthsAgo = value * multiplier;
            const startDate = new Date();
            startDate.setMonth(startDate.getMonth() - monthsAgo);
            result.dateFilter = {
              startDate: startDate.toISOString().split("T")[0],
              endDate: new Date().toISOString().split("T")[0],
            };
            result.searchText = result.searchText.replace(pattern, "").trim();
          }
        }

        // Extract specific dates
        const dateMatch = lowercaseQuery.match(/(\d{4})-(\d{2})-(\d{2})/);
        if (dateMatch) {
          result.dateFilter = {
            startDate: dateMatch[0],
            endDate: dateMatch[0],
          };
          result.searchText = result.searchText
            .replace(dateMatch[0], "")
            .trim();
        }

        // Extract year
        const yearMatch = lowercaseQuery.match(/year\s+(\d{4})|(\d{4})/);
        if (yearMatch) {
          const year = yearMatch[1] || yearMatch[2];
          result.dateFilter = {
            startDate: `${year}-01-01`,
            endDate: `${year}-12-31`,
          };
          result.searchText = result.searchText
            .replace(yearMatch[0], "")
            .trim();
        }

        // Extract file types
        const fileTypes = [
          "pdf",
          "doc",
          "docx",
          "xlsx",
          "xls",
          "txt",
          "png",
          "jpg",
          "jpeg",
          "ppt",
          "pptx",
        ];
        for (const type of fileTypes) {
          const regex = new RegExp(`\\b${type}\\b`, "i");
          if (regex.test(lowercaseQuery)) {
            result.fileTypeFilter = type;
            result.searchText = result.searchText.replace(regex, "").trim();
          }
        }

        // Clean up search text but preserve meaningful content
        result.searchText = result.searchText.replace(/\s+/g, " ").trim();

        return result;
      }

      // Improved Smart Search Endpoint

      expressApp.post(
        "/api/smart-search",
        authenticateToken,
        async (req, res) => {
          try {
            const { query } = req.body;

            if (!query || query.trim() === "") {
              return res.status(400).json({ error: "Query is required" });
            }

            console.log("Smart search query:", query);

            // Parse the query
            const parsedQuery = parseQuery(query);
            console.log("Parsed query:", parsedQuery);

            // Get all documents with their metadata
            let documentsQuery = `
      SELECT 
        d.id_document,
        d.document_name,
        d.document_place,
        d.dCreatedDate,
        d.dDescription,
        d.document_type,
        d.chemise_id,
        c.chemise_name,
        b.bureau_name,
        s.service_name
      FROM documents d
      JOIN chemises c ON d.chemise_id = c.id_chemise
      JOIN bureaus b ON c.bureau_id = b.id_bureau
      JOIN services s ON b.service_id = s.id_service
      WHERE 1=1
    `;

            const params = [];

            // Apply date filter
            if (parsedQuery.dateFilter) {
              documentsQuery += ` AND d.dCreatedDate BETWEEN ? AND ?`;
              params.push(
                parsedQuery.dateFilter.startDate,
                parsedQuery.dateFilter.endDate
              );
            }

            // Apply file type filter
            if (parsedQuery.fileTypeFilter) {
              documentsQuery += ` AND d.document_type = ?`;
              params.push(parsedQuery.fileTypeFilter);
            }

            const documents = db.prepare(documentsQuery).all(...params);

            if (documents.length === 0) {
              return res.json([]);
            }

            // If search text is empty after parsing, return filtered results
            if (!parsedQuery.searchText || parsedQuery.searchText.length < 2) {
              return res.json(
                documents.map((doc) => ({
                  ...doc,
                  score: 1.0,
                  type: "document",
                }))
              );
            }

            // Get query embedding
            const queryEmbedding = await getEmbedding(parsedQuery.searchText);

            // Calculate similarity for each document
            const results = [];
            const cleanQuery = cleanText(parsedQuery.searchText);
            const queryTerms = cleanQuery
              .split(/\s+/)
              .filter((term) => term.length > 2);

            for (const doc of documents) {
              // Create comprehensive document text with field weighting
              const docFields = {
                name: doc.document_name || "",
                place: doc.document_place || "",
                description: doc.dDescription || "",
                chemise: doc.chemise_name || "",
                bureau: doc.bureau_name || "",
                service: doc.service_name || "",
                date: doc.dCreatedDate || "",
              };

              // Clean all fields for text matching
              const cleanDocFields = {};
              Object.keys(docFields).forEach((key) => {
                cleanDocFields[key] = cleanText(docFields[key]);
              });

              // Combine fields for semantic search (weighted by importance)
              const semanticText = [
                docFields.name, // Highest weight
                docFields.name, // Duplicate for emphasis
                docFields.description,
                docFields.place,
                docFields.chemise,
                docFields.bureau,
                docFields.service,
              ].join(" ");

              // Calculate embedding similarity
              const docEmbedding = await getEmbedding(semanticText);
              const semanticScore = cosineSimilarity(
                queryEmbedding,
                docEmbedding
              );

              // Calculate keyword match score with field weighting
              let keywordScore = 0;
              let keywordMatches = 0;
              let totalPossible = 0;

              if (queryTerms.length > 0) {
                // Field weights for keyword matching
                const fieldWeights = {
                  name: 3.0,
                  description: 2.0,
                  place: 1.5,
                  chemise: 1.2,
                  bureau: 1.0,
                  service: 1.0,
                };

                for (const term of queryTerms) {
                  let termScore = 0;
                  let termMatches = 0;

                  for (const [field, text] of Object.entries(cleanDocFields)) {
                    if (text.includes(term)) {
                      termMatches++;
                      termScore += fieldWeights[field] || 1.0;
                    }
                  }

                  if (termMatches > 0) {
                    keywordMatches++;
                    keywordScore += termScore / termMatches; // Average across fields
                  }
                  totalPossible++;
                }

                if (totalPossible > 0) {
                  keywordScore =
                    (keywordScore / totalPossible) *
                    (keywordMatches / queryTerms.length);
                }
              }

              // Exact match boosting
              let exactMatchBoost = 0;
              for (const exactPhrase of parsedQuery.exactMatches) {
                const cleanExact = cleanText(exactPhrase);
                for (const fieldText of Object.values(cleanDocFields)) {
                  if (fieldText.includes(cleanExact)) {
                    exactMatchBoost += 0.3;
                    break;
                  }
                }
              }

              // Combine scores with improved weighting
              let finalScore =
                semanticScore * 0.6 + keywordScore * 0.4 + exactMatchBoost;

              // Ensure score is between 0 and 1
              finalScore = Math.max(0, Math.min(finalScore, 1));

              results.push({
                ...doc,
                score: finalScore,
                type: "document",
                debug: {
                  // Remove in production
                  semantic: semanticScore,
                  keyword: keywordScore,
                  exactBoost: exactMatchBoost,
                },
              });
            }

            // Sort by score and return results
            results.sort((a, b) => b.score - a.score);

            // Lower threshold for semantic search
            const filteredResults = results.filter((r) => r.score > 0.15);

            console.log(
              `Found ${filteredResults.length} results with score > 0.15`
            );
            console.log(
              "Top results:",
              filteredResults.slice(0, 3).map((r) => ({
                name: r.document_name,
                score: r.score,
                debug: r.debug,
              }))
            );

            res.json(filteredResults);
          } catch (error) {
            console.error("Error in smart search:", error);
            res.status(500).json({
              error: "Smart search failed",
              details: error.message,
            });
          }
        }
      );

      //  Check if model is ready
      expressApp.get(
        "/api/smart-search/status",
        authenticateToken,
        (req, res) => {
          res.json({
            ready: modelReady,
            loading: modelLoading,
          });
        }
      );

      // Initialize model on server start
      loadEmbeddingModel().catch((err) => {
        console.error("Failed to load model on startup:", err);
      });

      // ============ IMPROVED SMART SEARCH END ============

      // Test endpoint
      expressApp.get("/api/test", (req, res) => {
        res.json({ message: "Integrated backend is running!" });
      });

      // Start server
      server = expressApp.listen(PORT, "127.0.0.1", () => {
        console.log(`Integrated backend running on http://127.0.0.1:${PORT}`);
        isServerStarted = true;
        resolve();
      });

      server.on("error", (err) => {
        console.error("Server error:", err);
        reject(err);
      });
    } catch (error) {
      console.error("Error starting integrated server:", error);
      reject(error);
    }
  });
}

function createWindow() {
  // Prevent multiple windows
  if (mainWindow) {
    mainWindow.focus();
    return;
  }

  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    show: false,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      webSecurity: false,
    },
  });

  const startUrl = isDev
    ? "http://localhost:5173"
    : `file://${path.join(__dirname, "../dist/index.html")}`;

  console.log("Loading frontend from:", startUrl);

  mainWindow.once("ready-to-show", () => {
    mainWindow.show();
  });

  mainWindow.loadURL(startUrl);

  // Open DevTools in development
  if (isDev) {
    mainWindow.webContents.openDevTools();
  }

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

app.whenReady().then(async () => {
  if (isAppReady) return;
  isAppReady = true;

  try {
    console.log("Starting integrated backend...");
    await startIntegratedServer();
    console.log("Backend started successfully, creating window...");
    createWindow();
  } catch (error) {
    console.error("Failed to start integrated backend:", error);
    createWindow();
  }
});

// Prevent multiple instances
const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

app.on("window-all-closed", () => {
  if (server) {
    console.log("Closing integrated server...");
    server.close(() => {
      console.log("Server closed");
    });
    server = null;
    isServerStarted = false;
  }

  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0 && isAppReady) {
    createWindow();
  }
});
