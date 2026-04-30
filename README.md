# Archive Conduite De Projet - Documentation

## Table of Contents
- Overview
- Technology Stack
- Project Structure
- Backend
- Frontend
- Electron Desktop Application
- Setup and Installation
- API Endpoints
- Database Schema
- Development Guide

## Overview

Archive Conduite De Projet is a document management system designed to organize and manage administrative documents through a hierarchical structure of Services, Bureaux (Offices), Chemises (Folders), and Documents. The application is available as both a web application and a desktop application using Electron.

## Technology Stack

### Backend
- **Node.js** - JavaScript runtime
- **Express.js** - Web application framework
- **Better-SQLite3** - Synchronous SQLite3 database driver

### Frontend
- **React** - UI library
- **Vite** - Build tool and development server
- **Tailwind CSS** - Utility-first CSS framework

### Desktop Application
- **Electron** - Cross-platform desktop application framework

## Project Structure

```
ArchiveConduiteDeProjet/
├── Backend/                 # Server-side application
│   ├── routes/             # API route handlers
│   ├── server.js           # Express server entry point
│   ├── db.js               # Database configuration
│   ├── database.sqlite     # SQLite database file
│   └── createAdmin.js      # Admin user creation script
│
└── Frontend/               # Client-side application
    ├── electron/           # Electron desktop app configuration
    ├── src/                # React application source
    │   ├── Account/        # Authentication pages
    │   ├── api/            # API client utilities
    │   ├── components/     # Reusable React components
    │   ├── pages/          # Application pages
    │   └── assets/         # Static assets (icons, images)
    └── public/             # Public static files
```

## Backend

### Main Components

#### Server (`server.js`)
The Express server that handles all API requests, authentication, and serves as the backend for both web and Electron applications.

#### Database (`db.js`)
Configuration and initialization of the SQLite database using better-sqlite3. Manages database connections and queries.

#### Routes
- **`auth.js`** - Authentication and authorization endpoints (login, logout, password reset)
- **`users.js`** - User management (CRUD operations)
- **`services.js`** - Service management endpoints
- **`bureaus.js`** - Bureau (office) management endpoints
- **`chemises.js`** - Chemise (folder) management endpoints
- **`documents.js`** - Document management and file upload/download
- **`search.js`** - Global search functionality across all entities

#### Admin Creation (`createAdmin.js`)
Utility script to create an initial administrator account for the system.

### Environment Variables (`.env`)
```
PORT=3000
JWT_SECRET=your_secret_key
DATABASE_PATH=./database.sqlite
```

## Frontend

### Application Structure

#### Account Management
- **`Login.jsx`** - User authentication page
- **`ResetPassword.jsx`** - Password recovery functionality

#### API Client (`api/apiClient.js`)
Centralized API communication layer handling all HTTP requests to the backend with authentication token management.

#### Components
- **`NavBare.jsx`** - Top navigation bar with user info and logout
- **`SideBar.jsx`** - Side navigation menu for app sections

#### Pages
- **Service Management**
  - `Service.jsx` - List and manage services
  - `AddService.jsx` - Create new service
  - `EditService.jsx` - Edit existing service

- **Bureau Management**
  - `Bureaux.jsx` - List and manage bureaux
  - `AddBureau.jsx` - Create new bureau
  - `EditBureau.jsx` - Edit existing bureau

- **Chemise Management**
  - `Chemise.jsx` - List and manage chemises
  - `AddChemise.jsx` - Create new chemise
  - `EditChemise.jsx` - Edit existing chemise

- **Document Management**
  - `Document.jsx` - View and manage documents
  - `AddDoc.jsx` - Upload new document
  - `EditDocument.jsx` - Edit document metadata

- **Other Pages**
  - `AddPage.jsx` - Generic add page component
  - `Parametre.jsx` - Application settings and user preferences

#### Assets
Document type icons for visual representation:
- `pdf.svg` - PDF documents
- `doc.svg` - Word documents
- `excel.svg` - Excel spreadsheets
- `pptx.svg` - PowerPoint presentations

### Environment Configuration
- **`.env.development`** - Development environment variables
- **`.env.production`** - Production environment variables

### Build Configuration
- **`vite.config.js`** - Vite build configuration
- **`tailwind.config.js`** - Tailwind CSS customization
- **`postcss.config.js`** - PostCSS configuration
- **`eslint.config.js`** - ESLint linting rules

## Electron Desktop Application

### Structure
```
electron/
├── main.cjs              # Electron main process
├── preload.cjs           # Preload script for IPC
├── backend-modules/      # Embedded backend for standalone app
│   ├── routes/          # Backend routes (copied)
│   └── db.js            # Database configuration (copied)
├── archive.db           # Standalone SQLite database
└── database.sqlite      # Database file
```

### Main Process (`main.cjs`)
Manages application lifecycle, creates browser windows, and handles system-level operations.

### Preload Script (`preload.cjs`)
Bridges the renderer process (React app) with Node.js APIs securely through context isolation.

### Backend Integration
The Electron app can run with an embedded backend server or connect to an external backend server, providing flexibility for deployment.

## Setup and Installation

### Prerequisites
- Node.js (v14 or higher)
- npm or yarn package manager

### Backend Setup

```bash
# Navigate to backend directory
cd Backend

# Install dependencies
npm install

# Create .env file with required variables
# PORT, JWT_SECRET, DATABASE_PATH

# Create admin user
node createAdmin.js

# Start the server
npm start
```

### Frontend Setup

```bash
# Navigate to frontend directory
cd Frontend

# Install dependencies
npm install

# Development mode
npm run dev

# Build for production
npm run build

# Preview production build
npm run preview
```

### Electron Application

```bash
# From Frontend directory
# Build the Electron app
npm run electron:build

# Run in development
npm run electron:dev
```

## API Endpoints

### Authentication
- `POST /api/auth/login` - User login
- `POST /api/auth/logout` - User logout
- `POST /api/auth/reset-password` - Password reset

### Users
- `GET /api/users` - Get all users
- `GET /api/users/:id` - Get user by ID
- `POST /api/users` - Create new user
- `PUT /api/users/:id` - Update user
- `DELETE /api/users/:id` - Delete user

### Services
- `GET /api/services` - Get all services
- `GET /api/services/:id` - Get service by ID
- `POST /api/services` - Create new service
- `PUT /api/services/:id` - Update service
- `DELETE /api/services/:id` - Delete service

### Bureaux
- `GET /api/bureaus` - Get all bureaux
- `GET /api/bureaus/:id` - Get bureau by ID
- `GET /api/bureaus/service/:serviceId` - Get bureaux by service
- `POST /api/bureaus` - Create new bureau
- `PUT /api/bureaus/:id` - Update bureau
- `DELETE /api/bureaus/:id` - Delete bureau

### Chemises
- `GET /api/chemises` - Get all chemises
- `GET /api/chemises/:id` - Get chemise by ID
- `GET /api/chemises/bureau/:bureauId` - Get chemises by bureau
- `POST /api/chemises` - Create new chemise
- `PUT /api/chemises/:id` - Update chemise
- `DELETE /api/chemises/:id` - Delete chemise

### Documents
- `GET /api/documents` - Get all documents
- `GET /api/documents/:id` - Get document by ID
- `GET /api/documents/chemise/:chemiseId` - Get documents by chemise
- `POST /api/documents` - Upload new document
- `PUT /api/documents/:id` - Update document metadata
- `DELETE /api/documents/:id` - Delete document
- `GET /api/documents/:id/download` - Download document file

### Search
- `GET /api/search?q=query` - Global search across all entities

## Database Schema

### Users Table
```sql
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  password TEXT NOT NULL,
  role TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

### Services Table
```sql
CREATE TABLE services (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

### Bureaux Table
```sql
CREATE TABLE bureaux (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  service_id INTEGER,
  description TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (service_id) REFERENCES services(id)
);
```

### Chemises Table
```sql
CREATE TABLE chemises (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  bureau_id INTEGER,
  description TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (bureau_id) REFERENCES bureaux(id)
);
```

### Documents Table
```sql
CREATE TABLE documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  chemise_id INTEGER,
  file_path TEXT NOT NULL,
  file_type TEXT,
  file_size INTEGER,
  uploaded_by INTEGER,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (chemise_id) REFERENCES chemises(id),
  FOREIGN KEY (uploaded_by) REFERENCES users(id)
);
```

## Development Guide

### Adding New Features

1. **Backend Route**: Create route handler in `Backend/routes/`
2. **Frontend Page**: Create React component in `Frontend/src/pages/`
3. **API Integration**: Add API calls in `Frontend/src/api/apiClient.js`
4. **Navigation**: Update `SideBar.jsx` and routing in `App.jsx`

### Code Style
- Follow ESLint configuration provided
- Use Tailwind utility classes for styling
- Maintain consistent file naming (PascalCase for components)
- Use async/await for asynchronous operations

### Testing
- Test API endpoints using tools like Postman or Thunder Client
- Test frontend components in both web and Electron environments
- Verify database operations and constraints

### Building for Production

**Web Application**
```bash
cd Frontend
npm run build
# Deploy the 'dist' folder to your web server
```

**Desktop Application**
```bash
cd Frontend
npm run electron:build
# Find built application in 'dist-electron' folder
```

## Security Considerations

- JWT tokens for authentication
- Password hashing for user credentials
- File upload validation and sanitization
- SQL injection prevention through parameterized queries
- CORS configuration for API access
- Environment variables for sensitive data

## Contributing

When contributing to this project:
1. Create a feature branch from main
2. Follow the existing code structure and style
3. Test thoroughly before submitting pull requests
4. Update documentation for new features
5. Ensure backward compatibility

## License

[Specify your license here]

## Support

For issues and questions, please [create an issue] or contact the development team.