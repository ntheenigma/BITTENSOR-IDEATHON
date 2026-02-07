import {
  BraidPlan,
  BraidStep,
  BraidResult,
  BraidStepResult,
  CombinationStrategy,
  AdapterResponse,
  ParsedIntent,
} from '../types';
import { AdapterManager } from '../adapters/adapter-manager';
import { SUBNET_MAP } from '../subnets/registry';

/**
 * BraidOrchestrator implements OpenServ BRAID-style reasoning for multi-subnet
 * orchestration. It analyzes user intent, plans which subnets to invoke and in
 * what order, executes the plan, and combines results into a unified output.
 *
 * Combination strategies:
 *   - sequential:  Output of step N feeds into step N+1
 *   - parallel:    All steps run concurrently, results merged
 *   - conditional: Branch based on intermediate results
 *   - aggregation: Collect all outputs, produce summary
 *   - pipeline:    Transform data through a chain of subnets
 */
export class BraidOrchestrator {
  private adapterManager: AdapterManager;

  constructor(adapterManager: AdapterManager) {
    this.adapterManager = adapterManager;
  }

  /** Generate an execution plan from a parsed intent */
  planExecution(intent: ParsedIntent): BraidPlan {
    const planId = generateId();
    const strategy = intent.combinationHint ?? this.inferStrategy(intent);
    const steps = this.buildSteps(intent, strategy);

    return {
      id: planId,
      intent: intent.rawInput,
      steps,
      estimatedSubnets: intent.targetSubnets,
      combinationStrategy: strategy,
    };
  }

  /** Execute a BRAID plan end-to-end */
  async executePlan(plan: BraidPlan): Promise<BraidResult> {
    const totalStart = Date.now();
    let stepResults: BraidStepResult[];

    switch (plan.combinationStrategy) {
      case 'parallel':
        stepResults = await this.executeParallel(plan.steps);
        break;
      case 'sequential':
        stepResults = await this.executeSequential(plan.steps);
        break;
      case 'pipeline':
        stepResults = await this.executePipeline(plan.steps);
        break;
      case 'aggregation':
        stepResults = await this.executeParallel(plan.steps);
        break;
      case 'conditional':
        stepResults = await this.executeConditional(plan.steps);
        break;
      default:
        stepResults = await this.executeSequential(plan.steps);
    }

    const combinedOutput = this.combineResults(plan.combinationStrategy, stepResults);
    const reasoning = this.generateReasoning(plan, stepResults);

    return {
      planId: plan.id,
      steps: stepResults,
      combinedOutput,
      reasoning,
      subnetsUsed: stepResults.map((s) => s.subnetId),
      totalLatencyMs: Date.now() - totalStart,
    };
  }

  /** One-shot: parse intent, plan, execute, return combined result */
  async orchestrate(intent: ParsedIntent): Promise<BraidResult> {
    const plan = this.planExecution(intent);
    return this.executePlan(plan);
  }

  // ─── Strategy Inference ──────────────────────────────────────────────────

  private inferStrategy(intent: ParsedIntent): CombinationStrategy {
    const subnets = intent.targetSubnets.map((id) => SUBNET_MAP.get(id)).filter(Boolean);
    const categories = new Set(subnets.map((s) => s!.category));

    // If all subnets are the same category, aggregate their outputs
    if (categories.size === 1 && intent.targetSubnets.length > 1) {
      return 'aggregation';
    }

    // If the intent mentions chaining concepts (e.g., "train then deploy")
    if (intent.action.includes('then') || intent.action.includes('and then')) {
      return 'sequential';
    }

    // If one subnet produces data and another processes it
    const hasData = subnets.some((s) => ['data', 'search', 'news'].includes(s!.category));
    const hasCompute = subnets.some((s) => ['compute', 'training', 'coding'].includes(s!.category));
    if (hasData && hasCompute) {
      return 'pipeline';
    }

    // Default: run in parallel and merge
    if (intent.targetSubnets.length > 1) {
      return 'parallel';
    }

    return 'sequential';
  }

  // ─── Step Building ───────────────────────────────────────────────────────

  private buildSteps(intent: ParsedIntent, strategy: CombinationStrategy): BraidStep[] {
    return intent.targetSubnets.map((subnetId, index) => ({
      order: index,
      subnetId,
      action: intent.action,
      params: { ...intent.params },
      dependsOn: strategy === 'sequential' || strategy === 'pipeline'
        ? (index > 0 ? [index - 1] : [])
        : [],
      outputKey: `step_${index}_sn${subnetId}`,
    }));
  }

  // ─── Execution Strategies ────────────────────────────────────────────────

  private async executeParallel(steps: BraidStep[]): Promise<BraidStepResult[]> {
    const responses = await this.adapterManager.executeParallel(
      steps.map((step) => ({
        subnetId: step.subnetId,
        action: step.action,
        params: step.params,
      }))
    );

    return steps.map((step, i) => ({
      order: step.order,
      subnetId: step.subnetId,
      response: responses[i],
    }));
  }

  private async executeSequential(steps: BraidStep[]): Promise<BraidStepResult[]> {
    const results: BraidStepResult[] = [];

    for (const step of steps) {
      // Pass previous step's output as context if available
      const params = { ...step.params };
      if (results.length > 0) {
        const lastResult = results[results.length - 1];
        params._previousOutput = lastResult.response.data;
        params._previousSubnet = lastResult.subnetId;
      }

      const response = await this.adapterManager.execute(
        step.subnetId,
        step.action,
        params
      );

      results.push({
        order: step.order,
        subnetId: step.subnetId,
        response,
      });
    }

    return results;
  }

  private async executePipeline(steps: BraidStep[]): Promise<BraidStepResult[]> {
    const results: BraidStepResult[] = [];

    for (const step of steps) {
      const params = { ...step.params };

      // In pipeline mode, the output of each step becomes the input for the next
      if (results.length > 0) {
        const lastResult = results[results.length - 1];
        params.input = lastResult.response.data;
        params._pipelineStage = step.order;
        params._totalStages = steps.length;
      }

      const response = await this.adapterManager.execute(
        step.subnetId,
        step.action,
        params
      );

      results.push({
        order: step.order,
        subnetId: step.subnetId,
        response,
        transformedOutput: response.data,
      });
    }

    return results;
  }

  private async executeConditional(steps: BraidStep[]): Promise<BraidStepResult[]> {
    const results: BraidStepResult[] = [];

    for (const step of steps) {
      // Check if dependencies are met and successful
      const depsOk = step.dependsOn.every((depIndex) => {
        const dep = results[depIndex];
        return dep && dep.response.success;
      });

      if (!depsOk && step.dependsOn.length > 0) {
        results.push({
          order: step.order,
          subnetId: step.subnetId,
          response: {
            subnetId: step.subnetId,
            subnetName: SUBNET_MAP.get(step.subnetId)?.name ?? 'Unknown',
            success: false,
            data: null,
            error: 'Skipped: dependency step failed',
            latencyMs: 0,
            timestamp: Date.now(),
          },
        });
        continue;
      }

      const response = await this.adapterManager.execute(
        step.subnetId,
        step.action,
        step.params
      );

      results.push({
        order: step.order,
        subnetId: step.subnetId,
        response,
      });
    }

    return results;
  }

  // ─── Result Combination ──────────────────────────────────────────────────

  private combineResults(strategy: CombinationStrategy, results: BraidStepResult[]): unknown {
    const successful = results.filter((r) => r.response.success);

    switch (strategy) {
      case 'parallel':
      case 'aggregation':
        return {
          type: strategy,
          outputs: successful.map((r) => ({
            subnet: r.response.subnetName,
            subnetId: r.subnetId,
            data: r.response.data,
          })),
          summary: `Combined output from ${successful.length} subnets`,
          failedSubnets: results
            .filter((r) => !r.response.success)
            .map((r) => ({ subnetId: r.subnetId, error: r.response.error })),
        };

      case 'sequential':
      case 'pipeline':
        // The final step's output is the combined result
        const finalStep = successful[successful.length - 1];
        return {
          type: strategy,
          finalOutput: finalStep?.response.data ?? null,
          pipelineTrace: successful.map((r) => ({
            step: r.order,
            subnet: r.response.subnetName,
            output: r.response.data,
          })),
        };

      case 'conditional':
        return {
          type: strategy,
          outputs: results.map((r) => ({
            step: r.order,
            subnet: r.response.subnetName,
            executed: r.response.success,
            data: r.response.data,
            error: r.response.error,
          })),
        };

      default:
        return { outputs: successful.map((r) => r.response.data) };
    }
  }

  // ─── Reasoning Generation ────────────────────────────────────────────────

  private generateReasoning(plan: BraidPlan, results: BraidStepResult[]): string {
    const successful = results.filter((r) => r.response.success);
    const failed = results.filter((r) => !r.response.success);
    const subnetNames = results.map((r) => {
      const config = SUBNET_MAP.get(r.subnetId);
      return config?.name ?? `SN${r.subnetId}`;
    });

    let reasoning = `BRAID Orchestration Plan: "${plan.intent}"\n`;
    reasoning += `Strategy: ${plan.combinationStrategy}\n`;
    reasoning += `Subnets invoked: ${subnetNames.join(', ')}\n`;
    reasoning += `Results: ${successful.length}/${results.length} successful\n`;

    if (failed.length > 0) {
      reasoning += `\nFailed steps:\n`;
      for (const f of failed) {
        reasoning += `  - SN${f.subnetId}: ${f.response.error}\n`;
      }
    }

    reasoning += `\nTotal latency: ${results.reduce((sum, r) => sum + r.response.latencyMs, 0)}ms`;

    return reasoning;
  }
}

// ─── Helpers ───────────────────────────────────────────────────────────────────

function generateId(): string {
  // Simple unique ID without external dependency
  return `braid_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

// ─── Pre-built Combination Templates ───────────────────────────────────────────

/**
 * Example subnet combinations that showcase GLUE's power.
 * These are the "exciting combinations" referenced in the project docs.
 */
export const COMBINATION_TEMPLATES = {
  /** Research pipeline: gather data, analyze, generate report */
  researchPipeline: {
    name: 'Research Pipeline',
    description: 'Gather data from multiple sources, analyze, and generate a comprehensive report',
    subnets: [13, 5, 22, 1],
    strategy: 'pipeline' as CombinationStrategy,
    steps: ['Fetch data (Data Universe)', 'Search & index (OpenKaito)', 'Social context (Desearch)', 'Generate report (Apex)'],
  },

  /** Trading intelligence: signals + predictions + risk */
  tradingIntelligence: {
    name: 'Trading Intelligence',
    description: 'Combine trading signals, market predictions, and risk analysis',
    subnets: [76, 127, 28, 31],
    strategy: 'aggregation' as CombinationStrategy,
    steps: ['Trading signals (Taoshi)', 'Strategy competition (Sigma Arena)', 'Stock predictions (S&P 500 Oracle)', 'Candle analysis (Candles)'],
  },

  /** Full-stack AI app: compute + code + storage + deploy */
  fullStackAI: {
    name: 'Full-Stack AI Builder',
    description: 'Use compute for training, code generation for implementation, storage for assets',
    subnets: [64, 62, 45, 75],
    strategy: 'pipeline' as CombinationStrategy,
    steps: ['Provision compute (Chutes)', 'Generate code (Ridges)', 'Code assistance (Gen42)', 'Store assets (Hippius)'],
  },

  /** Multi-modal content: images + video + audio + text */
  multiModalContent: {
    name: 'Multi-Modal Content Studio',
    description: 'Generate text, images, video, and audio in one workflow',
    subnets: [1, 19, 67, 70],
    strategy: 'parallel' as CombinationStrategy,
    steps: ['Text content (Apex)', 'Image generation (Nineteen)', 'Video creation (LPT)', 'Audio generation (Audio Gen)'],
  },

  /** Data training loop: source data + label + train + fine-tune */
  trainingLoop: {
    name: 'Model Training Pipeline',
    description: 'Source data, label it, train a model, and fine-tune',
    subnets: [13, 49, 64, 37],
    strategy: 'pipeline' as CombinationStrategy,
    steps: ['Source data (Data Universe)', 'Label data (AIT)', 'Train model (Chutes)', 'Fine-tune (Finetuning)'],
  },

  /** Security audit: code analysis + audit + privacy */
  securityAudit: {
    name: 'Security & Privacy Suite',
    description: 'Audit code, detect vulnerabilities, add privacy layer',
    subnets: [74, 35, 61],
    strategy: 'sequential' as CombinationStrategy,
    steps: ['Security audit (BitAudit)', 'Execute tests (LogicNet)', 'Privacy verification (ZkTensor)'],
  },
};
