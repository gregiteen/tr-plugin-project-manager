import path from 'node:path';
import { lstatSync } from 'node:fs';
import {
  ownerRelative, requireRemoteBase, sameOwner, verifyPlanCatalog, verifyPlanInputs, verifyPlanLocation, verifyStageLanding,
} from './ownership.mjs';

export const openProjects = repository => repository.projects.filter(project => project.lane !== 'completed');

function masterName(repository) {
  const existing = openProjects(repository).filter(project => /_MASTER$/i.test(project.name));
  if (existing.length > 1) throw new Error(`Multiple open masters for ${repository.path}: ${existing.map(project => project.name).join(', ')}.`);
  return existing[0]?.name ??
    `${path.basename(repository.path).replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').toUpperCase() || 'REPOSITORY'}_MASTER`;
}

function relativeSuite(project, owner) {
  return Object.fromEntries(Object.entries(project.suite).map(([role, file]) => [role, ownerRelative(owner, file)]));
}

export function revalidateAssignment(assignment) {
  const { source, docs: owner, planRoot, projectScope, projects, writePaths, planInputs, split } = assignment;
  const folders = projects.map(project => project.folder);
  requireRemoteBase(owner);
  if (split) requireRemoteBase(source);
  verifyPlanLocation(source, planRoot);
  const binding = { owner, prefix: ownerRelative(owner, planRoot) };
  verifyPlanInputs(binding, folders, planInputs, writePaths);
  verifyPlanCatalog(binding, projectScope);
}

export function prepareAssignment(repository, projects, prior, { retryAfter = '', remote = true } = {}) {
  const binding = repository.ownership;
  if (!binding) throw new Error(`No verified plan checkout for ${repository.path}.`);
  const { source, owner, prefix, projectId, brain, split } = binding;
  const latest = prior.at(-1);
  if (latest && (!sameOwner(latest.assignment.docs, owner) || !sameOwner(latest.assignment.source, source) ||
      latest.assignment.brain !== brain)) {
    throw new Error(`The recorded stage owner or source brain changed. Restore or reconcile the original owner ${latest.assignment.docs.path} before retrying ${repository.path}.`);
  }
  const invalid = projects.find(project => !project.inputs || ['duplicate', 'invalid-folder'].includes(project.issue));
  if (invalid) throw new Error(`Cannot use plan input ${invalid.folder} in ${owner.path}: ${invalid.reason ?? 'no verified suite'}.`);
  const proposals = projects.map(project => ({
    ...project, folder: ownerRelative(owner, project.folder), suite: relativeSuite(project, owner),
  }));
  const files = Object.fromEntries(proposals.flatMap(project => Object.entries(project.suite)
    .map(([role, file]) => [file, project.inputs[role]])));
  const folders = proposals.map(project => project.folder);
  const consolidate = proposals.length > 1;
  const master = consolidate ? masterName(repository) : null;
  const masterPath = consolidate ? path.join(prefix, 'in-progress', master) : null;
  const archives = consolidate ? proposals.filter(project => project.name !== master)
    .map(project => path.join(prefix, 'archived', project.name)) : [];
  const collision = archives.find(archive => lstatSync(path.join(owner.path, archive), { throwIfNoEntry: false }));
  if (collision) throw new Error(`Archive target ${collision} already exists in ${owner.path}. Reconcile it before consolidation.`);
  const completion = consolidate ? [] : [path.join(prefix, 'completed', proposals[0].name)];
  const destinations = consolidate ? [masterPath, ...archives] : completion;
  const writePaths = [...new Set([...folders, ...destinations])];
  verifyPlanInputs(binding, folders, files, destinations);
  verifyPlanCatalog(binding, repository.projectScope);
  const names = proposals.map(project => project.name).sort();
  const previousConsolidation = prior.findLast(attempt => attempt.kind === 'consolidate' &&
    JSON.stringify([...attempt.sources].sort()) === JSON.stringify(names));
  const finished = kind => prior.findLast(attempt => attempt.kind === kind && attempt.name === proposals[0].name &&
    attempt.verifiedLanding);
  const priorSource = finished('source');
  const closedCycle = split ? finished('tracker') : priorSource?.revision !== proposals[0].revision ? priorSource : null;
  const docsStage = prior.findLast(attempt => attempt.kind === 'docs' && attempt.name === proposals[0].name &&
    (!closedCycle || prior.indexOf(attempt) > prior.indexOf(closedCycle)));
  let docsLanding;
  if (!consolidate && docsStage?.verifiedLanding) {
    try {
      docsLanding = verifyStageLanding(docsStage.assignment, docsStage.landings);
    } catch (error) {
      if (!(retryAfter > docsStage.startedAt && error.code === 'stage-undone')) throw error;
    }
  }
  if (consolidate && previousConsolidation?.verifiedLanding) {
    try {
      verifyStageLanding(previousConsolidation.assignment, previousConsolidation.landings);
      throw new Error(`Consolidation already landed in ${owner.path}. Sync the verified master and archive paths before retrying.`);
    } catch (error) {
      if (!(retryAfter > previousConsolidation.startedAt && error.code === 'stage-undone')) throw error;
    }
  }
  let sourceLanding;
  if (split && docsLanding && priorSource && prior.indexOf(priorSource) > prior.indexOf(docsStage)) {
    try {
      sourceLanding = { ...verifyStageLanding(priorSource.assignment, priorSource.landings), job: priorSource.id };
    } catch (error) {
      if (!(retryAfter > priorSource.startedAt && error.code === 'stage-undone')) throw error;
    }
  }
  const stage = consolidate ? 'consolidate' : sourceLanding ? 'tracker' : docsLanding ? 'source' : 'docs';
  if (remote) {
    requireRemoteBase(owner);
    if (split) requireRemoteBase(source);
  }
  return {
    stage, split, source, docs: owner, checkout: stage === 'source' ? source : owner,
    planRoot: binding.root, projectScope: repository.projectScope,
    projectId, brain, projects: proposals, planInputs: files, writePaths, master, masterPath, archives, docsLanding, sourceLanding,
    readOnly: stage === 'source' ? [{ path: owner.path, commit: docsLanding.commit }]
      : [{ path: source.path, commit: sourceLanding?.commit ?? source.base }],
  };
}
