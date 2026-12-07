
const USER_AGENT_RULE_ID = 999;
const REDIRECT_RULE_ID = 1000;

var ade = "https://movieboxonline.net/";

const DEFAULT_USER_AGENT = {
    name: "Referer",
    value: ade
};

const USER_AGENT_URL_FILTER = "hakunaymatata";

function applyDefaultUserAgentRule(callback) {
    const rules = [
        {
            id: USER_AGENT_RULE_ID,
            priority: 1,

            action: {
                type: "modifyHeaders",
                requestHeaders: [{
                    header: DEFAULT_USER_AGENT.name,
                    operation: "set",
                    value: DEFAULT_USER_AGENT.value
                }]
            },

            condition: {
                urlFilter: USER_AGENT_URL_FILTER,

                initiatorDomains: [
                    "watchcinex.us.ci",
                    "www.watchcinex.us.ci",
                    "localhost",
                    "watch22.shop",
                    "watch21.shop",
                    "apppi.shop"
                ],

                excludedRequestDomains: [
                    "bcdnt.hakunaymatata.com"
                ],

                resourceTypes: [
                    "xmlhttprequest",
                    "main_frame",
                    "sub_frame",
                    "media"
                ]
            }
        },

        // Redirect netmirror.ltd to netmirror.gold
        {
            id: REDIRECT_RULE_ID,
            priority: 1,

            action: {
                type: "redirect",
                redirect: {
                    transform: {
                        scheme: "https",
                        host: "netmirror.gold"
                    }
                }
            },

            condition: {
                requestDomains: [
                    "netmirror.ltd"
                ],

                resourceTypes: [
                    "main_frame"
                ]
            }
        }
    ];

    chrome.declarativeNetRequest.updateDynamicRules({
        removeRuleIds: [
            USER_AGENT_RULE_ID,
            REDIRECT_RULE_ID
        ],
        addRules: rules
    }, callback || (() => {}));
}

function disableRules(callback) {
    chrome.declarativeNetRequest.updateDynamicRules({
        removeRuleIds: [
            USER_AGENT_RULE_ID,
            REDIRECT_RULE_ID
        ]
    }, callback || (() => {}));
}

function loadState() {
    chrome.storage.sync.get(
        { enabled: true },
        ({ enabled }) => {
            if (enabled) {
                applyDefaultUserAgentRule();
            } else {
                disableRules();
            }
        }
    );
}

chrome.runtime.onInstalled.addListener(loadState);
chrome.runtime.onStartup.addListener(loadState);

chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === "sync" && changes.enabled) {
        loadState();
    }
});

loadState();
