// skeleton-core/config.js -- base agent configuration object.
// Extend or override this in each app before passing to summon().

const skeletonConfig = {
  agentName: "Skeleton Crew",
  skills: ["greeting"],
  triggers: ["message", "command", "webhook", "timer"],
};

export default skeletonConfig;
