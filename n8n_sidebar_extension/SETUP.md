# n8n Sidebar Extension Setup Guide

This guide provides step-by-step instructions for setting up the n8n Sidebar Extension in your environment, including both local development and cloud deployment options.

## 📋 Prerequisites

### Required Software
- **Node.js** (v18 or higher) - [Download](https://nodejs.org/)
- **npm** (v8 or higher) - Included with Node.js
- **Git** - [Download](https://git-scm.com/)
- **Chrome Browser** (v88 or higher) for extension testing

### Optional (for development)
- **VS Code** with recommended extensions:
  - TypeScript and JavaScript Language Features
  - ES7+ React/Redux/React-Native snippets
  - Tailwind CSS IntelliSense
  - Prettier - Code formatter

---

## 🚀 Quick Start (5 minutes)

### 1. Clone and Install
```bash
# Clone the repository
git clone <repository-url>
cd n8n_sidebar_extension

# Install dependencies
npm install
```

### 2. Build Extension
```bash
# Development build (with hot reload)
npm run dev

# Production build (optimized)
npm run build
```

### 3. Load Extension in Chrome
1. Open Chrome and navigate to `chrome://extensions/`
2. Enable "Developer mode" (toggle in top right)
3. Click "Load unpacked"
4. Select the `dist` folder from the project directory
5. The extension should now appear in your Chrome toolbar

### 4. Basic Configuration
1. Click the extension icon in Chrome toolbar
2. Go to **Settings** tab
3. **Configure Chat (Required for AI features)**:
   - Scroll to "Chat Settings" section
   - Add your OpenAI and/or Anthropic API keys
   - Test the keys to ensure they work
   - Select your preferred default provider and model
4. **Configure n8n Server (Optional)**:
   - Add n8n server details:
     - **Name**: My n8n Server  
     - **URL**: https://your-n8n-instance.com
     - **API Token**: [Your n8n API token]
   - Save configuration

🎉 **You're ready to go!** You can now use the Chat tab to generate n8n workflows with AI assistance.

---

## 🏠 Local Development Setup

### Environment Setup

#### 1. Development Dependencies
```bash
# Install all dependencies including dev tools
npm install

# Install global tools (optional but recommended)
npm install -g typescript @types/node
```

#### 2. Environment Configuration
Create a `.env.local` file in the project root:
```bash
# Development environment variables
NODE_ENV=development
VITE_APP_VERSION=dev
VITE_DEBUG_MODE=true

# Optional: Custom build settings
VITE_OUTPUT_DIR=dist
VITE_PUBLIC_PATH=/
```

#### 3. Development Scripts
```bash
# Start development mode with hot reload
npm run dev

# Run tests
npm test

# Run tests with coverage
npm run test:coverage

# Type checking
npm run type-check

# Linting
npm run lint
npm run lint:fix

# Build for production
npm run build

# Preview production build
npm run preview
```

### Local n8n Server Setup (Optional)

#### Option A: Docker Setup
```bash
# Create docker-compose.yml
cat > docker-compose.yml << EOF
version: '3.8'
services:
  n8n:
    image: docker.n8n.io/n8nio/n8n
    ports:
      - "5678:5678"
    environment:
      - N8N_BASIC_AUTH_ACTIVE=true
      - N8N_BASIC_AUTH_USER=admin
      - N8N_BASIC_AUTH_PASSWORD=admin
      - WEBHOOK_URL=http://localhost:5678/
    volumes:
      - n8n_data:/home/node/.n8n
volumes:
  n8n_data:
EOF

# Start n8n
docker-compose up -d

# Access n8n at http://localhost:5678
```

#### Option B: NPM Installation
```bash
# Install n8n globally
npm install n8n -g

# Start n8n
n8n start

# Or start with custom settings
N8N_BASIC_AUTH_ACTIVE=true N8N_BASIC_AUTH_USER=admin N8N_BASIC_AUTH_PASSWORD=admin n8n start
```

### Extension Development Workflow

#### 1. File Structure Understanding
```
src/
├── components/          # React components
│   ├── tabs/           # Main tab components
│   ├── ui/             # Reusable UI components
│   └── ...
├── lib/                # Core libraries
│   ├── services/       # Business logic services
│   └── utils/          # Utility functions
├── types/              # TypeScript definitions
├── test/               # Test files
└── main.tsx           # Entry point
```

#### 2. Development Commands
```bash
# Watch mode for development
npm run dev

# Test specific functionality
npm run test -- src/test/chat-builder-integration.test.ts

# Build and test extension
npm run build && npm run test
```

#### 3. Extension Reload Process
1. Make code changes
2. Save files (automatic rebuild with `npm run dev`)
3. Go to `chrome://extensions/`
4. Click the refresh icon on your extension
5. Test changes in the extension popup

---

## ☁️ Cloud Deployment Options

### Option 1: n8n Cloud Integration

#### Setup Steps:
1. **Create n8n Cloud Account**
   - Visit [n8n.cloud](https://n8n.cloud)
   - Sign up for an account
   - Create a new n8n instance

2. **Generate API Key**
   - In n8n Cloud dashboard, go to Settings
   - Navigate to "API Keys" section
   - Click "Create API Key"
   - Copy the generated key

3. **Configure Extension**
   - Open extension settings
   - Add new server:
     - **Name**: n8n Cloud
     - **URL**: `https://[your-instance].app.n8n.cloud`
     - **API Token**: [Your API key]
   - Test connection

### Option 2: Self-Hosted Cloud (VPS/AWS/GCP)

#### VPS Setup (Ubuntu/Debian):
```bash
# Update system
sudo apt update && sudo apt upgrade -y

# Install Docker
curl -fsSL https://get.docker.com -o get-docker.sh
sh get-docker.sh
sudo usermod -aG docker $USER

# Install Docker Compose
sudo curl -L "https://github.com/docker/compose/releases/download/v2.20.0/docker-compose-$(uname -s)-$(uname -m)" -o /usr/local/bin/docker-compose
sudo chmod +x /usr/local/bin/docker-compose

# Create n8n directory
mkdir ~/n8n && cd ~/n8n

# Create production docker-compose.yml
cat > docker-compose.yml << EOF
version: '3.8'
services:
  n8n:
    image: docker.n8n.io/n8nio/n8n
    restart: always
    ports:
      - "5678:5678"
    environment:
      - N8N_HOST=0.0.0.0
      - N8N_PORT=5678
      - N8N_PROTOCOL=https
      - NODE_ENV=production
      - WEBHOOK_URL=https://your-domain.com/
      - GENERIC_TIMEZONE=UTC
    volumes:
      - n8n_data:/home/node/.n8n
      - ./local_files:/files
volumes:
  n8n_data:
    external: true
EOF

# Create volume and start
docker volume create n8n_data
docker-compose up -d
```

#### AWS ECS Deployment:
```bash
# Install AWS CLI
pip install awscli

# Configure AWS credentials
aws configure

# Create ECS task definition
cat > n8n-task-definition.json << EOF
{
  "family": "n8n",
  "networkMode": "awsvpc",
  "requiresCompatibilities": ["FARGATE"],
  "cpu": "512",
  "memory": "1024",
  "executionRoleArn": "arn:aws:iam::ACCOUNT:role/ecsTaskExecutionRole",
  "containerDefinitions": [
    {
      "name": "n8n",
      "image": "docker.n8n.io/n8nio/n8n",
      "portMappings": [
        {
          "containerPort": 5678,
          "protocol": "tcp"
        }
      ],
      "environment": [
        {"name": "N8N_HOST", "value": "0.0.0.0"},
        {"name": "N8N_PORT", "value": "5678"},
        {"name": "N8N_PROTOCOL", "value": "https"}
      ],
      "logConfiguration": {
        "logDriver": "awslogs",
        "options": {
          "awslogs-group": "/ecs/n8n",
          "awslogs-region": "us-west-2",
          "awslogs-stream-prefix": "ecs"
        }
      }
    }
  ]
}
EOF

# Register task definition
aws ecs register-task-definition --cli-input-json file://n8n-task-definition.json
```

---

## 🔧 Extension Configuration

### API Key Setup

#### Getting n8n API Keys:
1. **n8n Cloud:**
   - Dashboard → Settings → API Keys → Create

2. **Self-hosted n8n:**
   - Settings → Users → [Your User] → API Keys → Create

3. **Local Development:**
   - Usually not required for basic auth setups
   - Use username/password in extension settings

### LLM Provider Setup (Required for Chat Functionality)

The chat feature requires API keys from OpenAI and/or Anthropic to function. At least one provider must be configured.

#### OpenAI Setup:
1. Visit [OpenAI API](https://platform.openai.com/api-keys)
2. Create new secret key (starts with `sk-...`)
3. In extension: Settings → **Chat Settings** section:
   - Paste your OpenAI API key in the OpenAI field
   - Click "Save OpenAI Key"
   - Click "Test Key" to verify it works

#### Anthropic Setup:
1. Visit [Anthropic Console](https://console.anthropic.com/keys)
2. Create new API key (starts with `sk-ant-...`)
3. In extension: Settings → **Chat Settings** section:
   - Paste your Anthropic API key in the Anthropic field  
   - Click "Save Anthropic Key"
   - Click "Test Key" to verify it works

#### Available Models:
- **OpenAI**: GPT-4, GPT-4 Turbo, GPT-3.5 Turbo
- **Anthropic**: Claude Sonnet 4, Claude Opus 4, Claude Opus 4.1

#### Chat Configuration:
After adding API keys, configure your chat preferences:
- **Default Provider**: Choose OpenAI or Anthropic
- **Default Model**: Select your preferred model
- **Temperature**: Adjust creativity (0 = focused, 1 = creative)
- **Max Tokens**: Set response length limit (100-4096)

### Security Settings Configuration

#### Network Security:
```json
{
  "enforceTlsOnly": true,
  "networkTimeoutMs": 30000,
  "enableRateLimiting": true,
  "maxApiRequestsPerMinute": 60
}
```

#### Privacy Settings:
```json
{
  "telemetryEnabled": false,
  "piiRedactionEnabled": true,
  "enableDataDeletion": true,
  "secretsStorageMode": "encrypted"
}
```

---

## 🧪 Testing Setup

### Running Tests
```bash
# Run all tests
npm test

# Run specific test suites
npm test src/test/chat-builder-integration.test.ts
npm test src/test/security-integration.test.ts
npm test src/test/full-pipeline-integration.test.ts

# Run with coverage
npm run test:coverage

# Watch mode for development
npm run test:watch
```

### Test Environment Setup
Tests automatically configure a mock environment. No additional setup required.

### Manual Testing Checklist
- [ ] Extension loads without errors
- [ ] Can connect to n8n server
- [ ] Workflows list loads correctly
- [ ] Chat builder generates valid workflows
- [ ] Workflow upload works
- [ ] Settings save and persist
- [ ] All tabs function correctly

---

## 🛠️ Troubleshooting

### Common Issues

#### Extension Won't Load:
```bash
# Check build errors
npm run build

# Verify manifest
cat dist/manifest.json

# Check console errors in Chrome DevTools
```

#### Can't Connect to n8n:
1. Verify n8n server is running
2. Check URL format (include https://)
3. Verify API token is correct
4. Test connection in browser first

#### Chat Builder Not Working:
1. **Check API Keys Configuration**:
   - Go to Settings → Chat Settings
   - Ensure at least one API key (OpenAI or Anthropic) is saved
   - Click "Test Key" to verify it works
   - Look for green checkmark indicating valid key

2. **Common API Key Errors**:
   - `"Failed to fetch"`: Check internet connection and API permissions
   - `"401 Unauthorized"`: API key is invalid or expired
   - `"400 Bad Request"`: Check API key format (OpenAI: `sk-...`, Anthropic: `sk-ant-...`)
   - `"Conversation not found"`: This is normal during API key testing

3. **Network Issues**:
   - Ensure Chrome extension has permission to access `api.openai.com` and `api.anthropic.com`
   - Check browser console for CORS or network errors
   - Try reloading the extension after configuration changes

4. **Test Step-by-Step**:
   - Start with API key testing in Settings
   - Try simple prompts like "Hello" first
   - Check browser DevTools Console for detailed error messages

#### Build Errors:
```bash
# Clear node modules and reinstall
rm -rf node_modules package-lock.json
npm install

# Clear build cache
rm -rf dist
npm run build
```

### Debug Mode
Enable debug logging:
```bash
# Set environment variable
export VITE_DEBUG_MODE=true
npm run dev
```

### Getting Help
1. Check the [Issues](https://github.com/anthropics/claude-code/issues) page
2. Review error messages in Chrome DevTools
3. Enable debug mode for detailed logging
4. Test with minimal configuration first

---

## 📚 Additional Resources

### Documentation
- [Chrome Extension Development](https://developer.chrome.com/docs/extensions/)
- [n8n API Documentation](https://docs.n8n.io/api/)
- [React Documentation](https://react.dev/)
- [TypeScript Documentation](https://www.typescriptlang.org/docs/)

### Development Tools
- [Chrome Extension Developer Tools](https://chrome.google.com/webstore/detail/chrome-extension-develope/ohmmkhmmmpcnpikjeljgnaoabkaalbgc)
- [React DevTools](https://chrome.google.com/webstore/detail/react-developer-tools/fmkadmapgofadopljbjfkapdkoienihi)
- [Redux DevTools](https://chrome.google.com/webstore/detail/redux-devtools/lmhkpmbekcpmknklioeibfkpmmfibljd)

### Community
- [n8n Community](https://community.n8n.io/)
- [Extension Issues](https://github.com/anthropics/claude-code/issues)
- [Development Discussions](https://github.com/anthropics/claude-code/discussions)

---

## 🎉 You're All Set!

Your n8n Sidebar Extension should now be configured and ready to use. The extension provides:

- **AI Chat Interface**: Create workflows with natural language
  - Starts with collapsed sidebar showing numbered chat icons
  - Click icons to switch between conversations
  - Click expand button to see full conversation list
  - Supports OpenAI and Anthropic models
- **Workflow Management**: View and execute n8n workflows
- **Quick Actions**: Fast workflow execution from toolbar
- **Scheduling**: Automated workflow execution
- **Analytics**: Usage tracking and insights
- **Security**: Enterprise-grade security features

### Using the Chat Interface:
1. **Go to Chat Tab**: Click "Chat" in the extension sidebar
2. **Start Collapsed**: Interface starts with small numbered icons for space efficiency
3. **Create New Chat**: Click the "+" icon to start a new conversation
4. **Switch Chats**: Click numbered icons (colored by provider: green=OpenAI, orange=Anthropic)
5. **Expand Sidebar**: Click the expand button to see full conversation titles
6. **Generate Workflows**: Ask the AI to create n8n workflows for your automation needs

Happy automating! 🚀

---

## 📝 Next Steps

1. **Explore Features**: Try the chat builder with simple workflow requests
2. **Configure Workflows**: Set up your most-used workflows as quick actions
3. **Set Up Scheduling**: Automate recurring workflows
4. **Customize Settings**: Configure security and privacy preferences
5. **Join Community**: Connect with other users and contribute feedback

For advanced configuration and development, see the detailed documentation in the project repository.