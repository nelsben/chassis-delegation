---
name: planning
description: "How to plan a body of work with the delegation mod: the interview, slicing into stories, writing an acceptance line, writing an update. Load it before writing a plan file or an Update entry."
---
# Planning a body of work

## The interview
Ask the person five things before you slice anything: what is true when this is done; who it is for; what is deliberately left out; how they will know it worked; what must not break. Write the answers down as the epic's outcome, its out-of-scope list and its acceptance lines.

## Slicing
Epic, then features, then stories, then tasks. A story delivers something a user can see or a caller can call. If a story's title names a file or a layer, it is a task. A task names the paths it may touch and fits one card. Put a spike first where you do not know enough to write a task's done lines.

## An acceptance line
One line, one fact, checkable by the check it names. Good: "A save file written by version 1 loads in version 2" with a unit check. Bad: "Saving works properly". Name `person` as the check only where a person must look. Words like "appropriate", "as needed" and "properly" are refused.

## Order
Give a task an `after` list only where it cannot be built or tested before the other merges. Order by habit is not order.

## Decisions and questions
Each choice made while planning goes in `decisions` with its reason. Each thing still open goes in `open_questions`; mark it as blocking only if work filed today would be wrong without the answer.

## An update
What finished since the last one, what is in flight, what is next, the decisions made, the open questions, the risks, the worker spend. The mod drafts the facts. You add what they mean: is the epic on course, and what would change that.
