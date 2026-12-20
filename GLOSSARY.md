# KubeRocketCI Portal

The web UI of KubeRocketCI: people see and manage the platform's codebases, pipelines, deployments and the services around them.

## Language

### Agent Substrate

Terms shared with the dispatcher match `krci-agent-dispatcher/GLOSSARY.md`.

**Agent Substrate**:
The sandbox platform that runs isolated actors on a shared set of workers.
_Avoid_: Substrate cluster, sandbox service

**Factory**:
Agent Substrate as the portal names it to its users. Portal text says Factory where the other terms of this section say Agent Substrate.
_Avoid_: Agent Substrate, Substrate, Fabric (in portal text)

**Factory mode**:
The portal mode that shows the Factory fleet and the agents that run on it.
_Avoid_: agent mode, fabric mode, agent view, substrate mode

**Fleet**:
Everything one Agent Substrate holds at one time: its atespaces, actors, workers and worker pools.
_Avoid_: cluster, inventory, estate

**Atespace**:
A named group of actors and actor templates in Agent Substrate that shares one set of access rules.
_Avoid_: namespace, tenant

**Actor**:
An isolated Agent Substrate sandbox whose state survives suspend and resume. An actor that the dispatcher made hosts one agent.
_Avoid_: agent, sandbox, container, pod

**Actor template**:
The fixed recipe an actor starts from: image, environment and size; the dispatcher makes one per issue.
_Avoid_: template (alone), profile

**Actor state**:
The lifecycle state of an actor: running, suspended, crashed, or transitional (resuming, suspending, reverting, deleting, or a state Agent Substrate does not name); unknown when the actor cannot be read.
_Avoid_: status (alone)

**Worker**:
A pre-started Agent Substrate pod that can host actors up to its capacity.
_Avoid_: runner, slot, node

**Worker pool**:
A set of workers of one size and sandbox class, kept at a desired number of replicas.
_Avoid_: pool (alone), node pool

**Sandbox class**:
The sandbox runtime family a worker pool runs, `gvisor` or `microvm`. The first snapshot of an actor records its sandbox class, and the actor runs only on that class afterwards.
_Avoid_: runtime (alone), isolation level, sandbox type

**Egress policy**:
The rules of one actor for its outbound traffic: HTTPS rules, on which the egress gateway can add credentials, and TLS passthrough rules, which allow a host and port only. Every other host is denied. An actor has at most one.
_Avoid_: allowlist, firewall, guardrails, network policy

**Egress gateway**:
The Agent Substrate component that all outbound traffic of an actor passes through; it applies the egress policy of the actor.
_Avoid_: proxy, PEP, firewall

**Worker labels**:
The labels of a worker pool: the `metadata.labels` of its WorkerPool, which Agent Substrate copies to each of its workers. A worker pool with no worker shows none.
_Avoid_: pool labels, node labels, tags

**Worker selector**:
The labels of an actor template that a worker must have to host an actor of that template: every key must equal the worker label of that key. No worker selector: every worker matches.
_Avoid_: node selector, pool selector, affinity

**Room size**:
Of a worker pool: the largest CPU limit and the largest memory limit over the current actor templates that can use it, those whose worker selector matches an active, registered worker of the worker pool. The two maxima can come from different templates, so the room size can be larger than any one template. None of these templates sets limits, or no current actor template at all: no room size; room counts actors only.
_Avoid_: agent size, template size, fleet room size

**Room**:
The number of actors of the room size that the active, registered workers of a worker pool can still host, runtime overhead included. No room size: the number of actors that the worker capacity still allows. Room zero: no active, registered worker can host an actor of the room size; an actor of a smaller template may still fit. A worker that no worker selector matches adds no room. Fleet room: the sum over the worker pools.
_Avoid_: headroom, free capacity, slots

**Room state**:
The state of room in a worker pool. Room: room above zero. Full: room zero; a worker would fit an actor of the room size if it hosted no actor. Too small: room zero; no worker fits one actor of the room size even when it hosts no actor. With no room size, or limited by the actor count alone, too small is "no actor capacity": the workers have an actor capacity of zero. No worker: no worker is active and registered. No template: actor templates exist and no worker selector matches a worker of the worker pool; a configuration fact, never a warning or an error, and nothing in fleet room. A worker pool with no room is a warning while another worker pool has room, and an error, "no room in the fleet", when the fleet has room zero.
_Avoid_: saturated, exhausted

**Limited by**:
The worker resources (actor count, CPU, memory) that bound room: on each active, registered worker of a worker pool, the resources whose free amount fits the fewest actors of the room size. Several when workers are bound by different resources or one worker by several. In a too small worker pool: the resources that fit no actor on a worker that hosts no actor. None when the room state is no worker or no template.
_Avoid_: bottleneck, constrained by

**Snapshot**:
The saved state of an actor; the durable snapshot is the one a resume or revert restores.
_Avoid_: checkpoint, backup, image

**Pending snapshot**:
The latest snapshot of an actor while its durable copy is still being written; a resume now restores an older snapshot.
_Avoid_: not durable snapshot, uploading snapshot

**Needs attention**:
A fleet condition an operator acts on: a crashed actor, an actor that no worker pool can host (its worker selector matches no active, registered worker while the fleet has one), a worker pool with fewer ready replicas than desired, a worker that is not active, or a pending snapshot. An error stops work now; a warning (a draining worker, a pending snapshot) can clear on its own.
_Avoid_: alert, issue, problem, incident

### Agents

**Dispatcher**:
The service that receives GitLab events and runs agents in actors, one atespace per dispatcher.
_Avoid_: waker, controller

**Agent**:
Claude working on one GitLab issue inside an actor. The agent follows its issue: after a stop and a re-enable, a new session runs in a new actor.
_Avoid_: actor, bot

**Issue**:
The GitLab issue an agent works on, named by project path and issue number.
_Avoid_: task, ticket, job

**Issue branch**:
The branch the agent works on for one issue; the source branch of its merge request.
_Avoid_: agent branch, feature branch

**Turn**:
One round on an issue: the comments no turn of the session covered yet, then one agent run, then one reply. A run that fails still ends in a reply and is a turn.
_Avoid_: run, iteration, round

**Turn limit**:
The number of turns after which an issue's agent is put in error instead of resumed.
_Avoid_: max turns, cap

**Review run**:
One run of the review pipeline for a merge request, started by a change to the merge request or by a recheck: a PipelineRun on Tekton, a merge request pipeline on GitLab CI.
_Avoid_: check, verify (that runs in the actor), review pipeline (for the run), pipeline (alone)

**Agent profile**:
The description of one kind of agent, such as go, python or node: agent image, egress hosts and env in its profile entry; setup, verify and prompt in the profile file of the agent image. The dispatcher maps each project to one and copies its profile entry into the actor template and the egress policy at actor create; an actor keeps the profile it was created with.
_Avoid_: actor profile, toolchain, language, flavour, template

**Agent image**:
The image an actor runs: the tools of one kind of agent and the image side of its agent profile.
_Avoid_: agent (for the image)

**Agent model**:
The Claude model an agent runs with: the dispatcher's `AGENT_MODEL`, copied into the actor template at actor create; an actor keeps the model it was created with.
_Avoid_: profile model, LLM, model (alone)

### Source

Terms shared with `krci-mcp-server/GLOSSARY.md`.

**Project**:
A unit of source code that KubeRocketCI builds and deploys: one Codebase resource, identified by its namespace and its name. A library and a service are both Projects.
_Avoid_: Codebase (the Kubernetes resource name only), repository, application, component

**Branch**:
A Git branch of a Project that KubeRocketCI builds: one CodebaseBranch resource, identified by its Project and its Git branch name. The name of the resource does not identify it.
_Avoid_: CodebaseBranch (the Kubernetes resource name only), codebase branch, ref

**Default Branch**:
The Branch of a Project whose Git branch name is `spec.defaultBranch` of its Project.
_Avoid_: main branch, first Branch, base branch

**Stale Branch**:
A Branch whose Git branch the codebase operator did not find in the Git repository at its last check: the `Stale` condition is True, or the Branch has the label `app.edp.epam.com/stale` and no `Stale` condition. The default Branch of a Project is never stale: the operator does not check it. A build of a stale Branch does not start.
_Avoid_: deleted branch, orphan branch

**Version**:
An image tag of a Project that a Build run of a Branch recorded. A Deploy run deploys only a Version.
_Avoid_: artifact, build, image (alone)

### Delivery

Terms shared with `krci-mcp-server/GLOSSARY.md`.

**Deployment**:
A set of Projects that KubeRocketCI deploys together through a sequence of Environments: one CDPipeline resource, identified by its namespace and its name. Its Environments are the Stage resources whose `spec.cdPipeline` names it. Not a Kubernetes Deployment.
_Avoid_: CDPipeline (the Kubernetes resource name only), CD pipeline, release

**Environment**:
One target of a Deployment, a cluster and a namespace that the Deployment deploys its Projects to: one Stage resource, identified by its Deployment and its name in the Deployment (`spec.name`). The name of the resource does not identify it. Its namespace is the target namespace of the deploy, not the namespace of the Stage resource. An Environment is configuration; the deployed state is in Argo CD.
_Avoid_: Stage (the Kubernetes resource name only), target, namespace (for the Environment)

**Version source**:
Where an Environment takes the Versions of one Project: the Branch that the Deployment names for the Project, or, for a Project that the Deployment promotes, the Versions that the previous Environment promoted.
_Avoid_: input stream, image stream, verified stream

**Latest version**:
The newest Version of the Version source of a Project for one Environment.
_Avoid_: last tag, head version

**Stable version**:
The newest Version of a Project that a Deploy run of one Environment promoted.
_Avoid_: verified version, last good version

**Deployed version**:
The Version that Argo CD is told to run for one Project in one Environment. Desired state: it does not prove that the workload runs it.
_Avoid_: running version, current version

**Deployed state**:
For each Project of an Environment: its Deployed version, its health and its sync.
_Avoid_: Application (the Argo CD resource name only), status (alone)

### PipelineRuns

Terms shared with `krci-mcp-server/GLOSSARY.md`.

**Build run**:
A PipelineRun that builds a Branch and records a Git tag for the result.
_Avoid_: build (alone, for the run), CI run, release

**Last Build run**:
The newest Build run of a Branch, live or archived, in the order of the PipelineRun list.
_Avoid_: latest build, current build, last build

**Git tag**:
The tag that a Build run records for its result: the run result `VCS_TAG`. A run that is not a Build run has none.
_Avoid_: VCS tag, release tag

**Deploy run**:
A PipelineRun that deploys one Version of every Project of a Deployment to one Environment. Its labels `cdpipeline` (the name of the Deployment) and `cdstage` (the resource name of the Environment) identify the Environment.
_Avoid_: deployment (for the run), release, rollout

**AutoDeploy run**:
A Deploy run with the label `cdstagedeploy`. The codebase operator sets it on the run that it creates for a CDStageDeploy; a Rerun of it keeps the label and is an AutoDeploy run too.
_Avoid_: automatic run, auto run

**Clean run**:
A PipelineRun that deletes the Argo CD applications of one Environment. It carries the Environment labels of a Deploy run.

**Rerun**:
A PipelineRun that a Caller creates from an earlier PipelineRun, its Source run, with the same Pipeline, params, labels and workspaces. The Caller can change params.
_Avoid_: retry, re-trigger, Run again (the Portal button label only)

**Source run**:
The PipelineRun that a Rerun copies.
_Avoid_: original run, parent run

**Caller**:
The user or the ServiceAccount whose token a request of the KubeRocketCI API carries.
_Avoid_: client, user (alone), agent

**Caller token**:
The bearer that the Portal sends to the cluster for a session: the Keycloak ID token, or the ServiceAccount token of a token login. "Copy Token" gives it; its expiry time is its `exp` claim.
_Avoid_: access token (a different Keycloak token), API key, Portal token

**Host**:
The AI assistant application that starts `krci-mcp-server` over stdio and reads its configuration: Claude Code, VS Code or Codex.
_Avoid_: client, MCP client, IDE

**PipelineRun reference**:
The namespace and the name that identify one PipelineRun.
_Avoid_: run ID, run reference, result ID

**Run view**:
The detail level of a PipelineRun read: `full` (default) with Tasks, Steps and results, or `basic` with the identity, the status, the Git facts, the link and the failure cause of the run.
_Avoid_: compact read, summary, projection, field mask

**Change number**:
The number that the Git server gives to a proposed change of a Project: a pull request number or a merge request number.
_Avoid_: PR number, MR number, pull request ID, merge request IID

**Revision**:
One state of a change, identified by a commit SHA. A new push to the change makes a new revision.
_Avoid_: patchset, head SHA, commit (alone)

**Source branch**:
The Git branch that a change comes from. A run with a change number has it: a Review run, and a Build run that Git starts after the merge. A Gerrit change has none. It is not always a Branch of the Project.
_Avoid_: head branch, head ref, feature branch

**Live store**:
The cluster as a store of PipelineRuns and TaskRuns, read with the Caller token.
_Avoid_: Kubernetes store, cluster store

**Run history**:
Tekton Results as a store of ended PipelineRuns, their TaskRuns and their logs, read with the Portal ServiceAccount. The contract keeps the word archive in `origin: archived` and the tags `archive_not_configured` and `archive_unreachable`.
_Avoid_: archive (in code names), history store, Tekton Results (for the store)

**Live PipelineRun**:
A PipelineRun that the cluster holds: in progress, or ended a short time ago.
_Avoid_: active run, current run, Kubernetes run

**Archived PipelineRun**:
An ended PipelineRun that only the run history holds. It can be read, but not stopped or deleted.
_Avoid_: historical run, history record, Tekton Results run

**Task log**:
The log that the run history stores for the TaskRuns of one Task: each line with the prefix of its Step, each attempt of a retried Task, the newest last.
_Avoid_: TaskRun log, pod log, build log

**Log state**:
The answer of the logs call: `available`, `notReady`, `unavailable`, `empty` or `noMatch`. A result, not an error.
_Avoid_: log status, log error

### Security findings

**Level**:
Where a finding was found: Code (the source of a branch), Image (an image built from a branch) or Runtime (a container running in an Environment). The findings of two levels are never added.
_Avoid_: layer, tier

**Verdict**:
The state of one target, such as a project's level, an Environment or an Application: its worst active severity and its count, or Clean, No scan data or Not running. It comes from the scan or container that represents each report kind, never from a sum.
_Avoid_: score, grade, rating

**Needs attention (findings)**:
A target whose verdict is Critical or High. Not the fleet condition of Agent Substrate.
_Avoid_: at risk, vulnerable, insecure

**Project (findings)**:
A codebase of the tenant's CI scans or a Codebase the caller can read, judged at Code and Image by the scans of its default branch.
_Avoid_: codebase (in page text), application
