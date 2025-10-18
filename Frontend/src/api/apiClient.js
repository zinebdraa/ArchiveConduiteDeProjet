// src/api/apiClient.js
import axios from "axios";

const DEV_URL = "http://localhost:3001";
const PROD_URL = "http://127.0.0.1:3001";

// Vite exposes env variables prefixed with VITE_ at build time via import.meta.env
const envUrl = import.meta.env.VITE_API_URL;

// Choose baseURL: explicit VITE_API_URL if provided, else fallback on NODE env
const baseURL =
  envUrl ||
  (import.meta.env.MODE === "development" ? DEV_URL : PROD_URL);

const api = axios.create({
  baseURL,
  headers: {
    "Content-Type": "application/json",
  },
  timeout: 15000,
});

export default api;
