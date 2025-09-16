// Workflow Builder Types for enhanced workflow generation

export interface WorkflowTemplate {
  id: string
  name: string
  description: string
  category: WorkflowCategory
  subcategory?: string
  tags: string[]
  difficulty: 'beginner' | 'intermediate' | 'advanced'
  estimatedTime: number // minutes
  nodes: TemplateNode[]
  connections: TemplateConnection[]
  variables: TemplateVariable[]
  credentials: string[]
  documentation: WorkflowDocumentation
  examples: WorkflowExample[]
  metadata: TemplateMetadata
  isBuiltIn: boolean
  version: string
  author?: string
  rating: number
  usageCount: number
  createdAt: number
  updatedAt: number
}

export interface TemplateNode {
  id: string
  name: string
  type: 'trigger' | 'action' | 'condition'
  nodeType: string
  position: [number, number]
  parameters: Record<string, any>
  description?: string
  isConfigurable: boolean
  requiredFields: string[]
  optionalFields: string[]
  validation?: NodeValidation[]
  documentation?: string
}

export interface TemplateConnection {
  source: string
  sourceHandle: string
  target: string
  targetHandle: string
  condition?: string
  label?: string
}

export interface TemplateVariable {
  name: string
  type: 'string' | 'number' | 'boolean' | 'object' | 'array'
  description: string
  defaultValue?: any
  required: boolean
  validation?: VariableValidation
  examples?: any[]
}

export interface NodeValidation {
  field: string
  type: 'required' | 'format' | 'range' | 'custom'
  message: string
  rule?: any
}

export interface VariableValidation {
  min?: number
  max?: number
  pattern?: string
  allowedValues?: any[]
  customValidator?: string
}

export interface WorkflowDocumentation {
  overview: string
  setup: string[]
  usage: string
  troubleshooting: string[]
  references: string[]
  changelog?: ChangelogEntry[]
}

export interface ChangelogEntry {
  version: string
  date: number
  changes: string[]
  breaking?: boolean
}

export interface WorkflowExample {
  name: string
  description: string
  inputData: any
  expectedOutput: any
  notes?: string
}

export interface TemplateMetadata {
  industry?: string[]
  useCase: string[]
  integrations: string[]
  complexity: number // 1-10 scale
  maintenanceLevel: 'low' | 'medium' | 'high'
  lastTested?: number
  compatibility: string[]
  prerequisites?: string[]
}

export type WorkflowCategory = 
  | 'automation'
  | 'data-processing'
  | 'notifications'
  | 'integrations'
  | 'monitoring'
  | 'content-management'
  | 'e-commerce'
  | 'marketing'
  | 'development'
  | 'operations'
  | 'analytics'
  | 'security'
  | 'custom'

export interface WorkflowBuilder {
  id: string
  name: string
  description?: string
  templateId?: string
  nodes: BuilderNode[]
  connections: BuilderConnection[]
  variables: Record<string, any>
  settings: WorkflowBuilderSettings
  validation: WorkflowValidation
  progress: BuilderProgress
  metadata: WorkflowBuilderMetadata
  createdAt: number
  updatedAt: number
}

export interface BuilderNode extends TemplateNode {
  status: 'configured' | 'needs-configuration' | 'error' | 'valid'
  errors: string[]
  warnings: string[]
  isLocked: boolean
  userModified: boolean
  suggestions?: NodeSuggestion[]
}

export interface BuilderConnection extends TemplateConnection {
  isValid: boolean
  errors: string[]
  suggestions?: ConnectionSuggestion[]
}

export interface NodeSuggestion {
  type: 'configuration' | 'optimization' | 'alternative' | 'addition'
  message: string
  action?: SuggestionAction
  priority: 'low' | 'medium' | 'high'
}

export interface ConnectionSuggestion {
  type: 'routing' | 'error-handling' | 'data-transformation'
  message: string
  action?: SuggestionAction
  priority: 'low' | 'medium' | 'high'
}

export interface SuggestionAction {
  type: 'auto-fix' | 'show-help' | 'open-config' | 'add-node' | 'modify-connection'
  parameters?: Record<string, any>
}

export interface WorkflowBuilderSettings {
  autoSave: boolean
  enableSuggestions: boolean
  enableValidation: boolean
  enableOptimization: boolean
  preferredNodeTypes: string[]
  errorHandlingStrategy: 'strict' | 'permissive' | 'warn-only'
  generateComments: boolean
  includeExamples: boolean
}

export interface WorkflowValidation {
  isValid: boolean
  score: number // 0-100
  errors: ValidationError[]
  warnings: ValidationWarning[]
  suggestions: ValidationSuggestion[]
  lastValidated: number
}

export interface ValidationError {
  id: string
  severity: 'critical' | 'high' | 'medium' | 'low'
  type: 'structure' | 'configuration' | 'logic' | 'performance' | 'security'
  message: string
  nodeId?: string
  connectionId?: string
  field?: string
  fix?: ValidationFix
}

export interface ValidationWarning {
  id: string
  type: 'performance' | 'best-practice' | 'maintenance' | 'compatibility'
  message: string
  nodeId?: string
  connectionId?: string
  recommendation?: string
}

export interface ValidationSuggestion {
  id: string
  type: 'optimization' | 'enhancement' | 'alternative' | 'cleanup'
  message: string
  impact: 'low' | 'medium' | 'high'
  effort: 'low' | 'medium' | 'high'
  action?: ValidationFix
}

export interface ValidationFix {
  type: 'auto' | 'guided' | 'manual'
  description: string
  steps?: string[]
  code?: string
  parameters?: Record<string, any>
}

export interface BuilderProgress {
  step: number
  totalSteps: number
  phase: 'planning' | 'building' | 'configuring' | 'validating' | 'testing' | 'complete'
  completedTasks: string[]
  remainingTasks: string[]
  estimatedTimeRemaining: number // minutes
}

export interface WorkflowBuilderMetadata {
  generatedFromChat: boolean
  chatMessageId?: string
  conversationId?: string
  userRequirements: string[]
  designDecisions: DesignDecision[]
  performanceMetrics?: PerformanceMetrics
  testResults?: TestResult[]
}

export interface DesignDecision {
  decision: string
  reason: string
  alternatives: string[]
  timestamp: number
  confidence: number // 0-1
}

export interface PerformanceMetrics {
  estimatedExecutionTime: number
  memoryUsage: number
  networkCalls: number
  complexity: number
  scalability: 'low' | 'medium' | 'high'
}

export interface TestResult {
  id: string
  name: string
  type: 'unit' | 'integration' | 'end-to-end'
  status: 'passed' | 'failed' | 'skipped'
  duration: number
  error?: string
  coverage?: number
  timestamp: number
}

// Workflow Generation Context
export interface WorkflowGenerationContext {
  userRequirements: string
  conversationHistory: string[]
  availableNodes: NodeInfo[]
  serverCapabilities: ServerCapabilities
  userPreferences: UserPreferences
  constraints: GenerationConstraints
}

export interface NodeInfo {
  type: string
  name: string
  description: string
  category: string
  parameters: NodeParameter[]
  documentation: string
  examples: NodeExample[]
  isAvailable: boolean
  credentialsRequired: boolean
}

export interface NodeParameter {
  name: string
  type: string
  description: string
  required: boolean
  default?: any
  options?: any[]
  validation?: any
}

export interface NodeExample {
  name: string
  description: string
  configuration: Record<string, any>
  useCase: string
}

export interface ServerCapabilities {
  version: string
  availableNodes: string[]
  enabledFeatures: string[]
  credentialTypes: string[]
  maxWorkflowSize: number
  supportedTriggers: string[]
  customNodes: string[]
}

export interface UserPreferences {
  preferredNodes: string[]
  avoidedNodes: string[]
  errorHandling: 'minimal' | 'comprehensive' | 'custom'
  codeStyle: 'simple' | 'documented' | 'enterprise'
  includeExamples: boolean
  generateTests: boolean
  optimizePerformance: boolean
}

export interface GenerationConstraints {
  maxNodes: number
  maxComplexity: number
  requiredIntegrations: string[]
  excludedIntegrations: string[]
  performanceRequirements?: PerformanceRequirements
  securityRequirements?: SecurityRequirements
}

export interface PerformanceRequirements {
  maxExecutionTime: number
  maxMemoryUsage: number
  maxNetworkCalls: number
  cacheStrategy: 'none' | 'aggressive' | 'conservative'
}

export interface SecurityRequirements {
  dataEncryption: boolean
  auditLogging: boolean
  accessControl: boolean
  inputValidation: boolean
  outputSanitization: boolean
}

// Workflow Generation Pipeline
export interface WorkflowGenerationPipeline {
  stages: GenerationStage[]
  currentStage: number
  context: WorkflowGenerationContext
  result?: WorkflowBuilder
  errors: string[]
  warnings: string[]
  startTime: number
  endTime?: number
}

export interface GenerationStage {
  name: string
  description: string
  processor: string
  config: Record<string, any>
  status: 'pending' | 'running' | 'completed' | 'failed' | 'skipped'
  startTime?: number
  endTime?: number
  result?: any
  errors: string[]
}

export interface WorkflowOptimization {
  type: 'performance' | 'reliability' | 'maintainability' | 'cost'
  description: string
  impact: 'low' | 'medium' | 'high'
  effort: 'low' | 'medium' | 'high'
  changes: OptimizationChange[]
  metrics?: OptimizationMetrics
}

export interface OptimizationChange {
  type: 'add-node' | 'remove-node' | 'modify-node' | 'add-connection' | 'remove-connection' | 'modify-settings'
  nodeId?: string
  connectionId?: string
  before?: any
  after?: any
  reason: string
}

export interface OptimizationMetrics {
  performanceGain?: number
  reliabilityImprovement?: number
  maintenanceReduction?: number
  costSaving?: number
  complexityReduction?: number
}