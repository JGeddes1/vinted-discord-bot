import axios from 'axios';
import ProxyManager from './proxy_manager.js';
import { getRandom } from 'random-useragent';
import Logger from './logger.js';
import ConfigurationManager from './config_manager.js';

// Global request queue - throttle increases after initialization
let initializationComplete = false;
let lastRequestTime = 0;
const INIT_REQUEST_DELAY = 2000; // 2 seconds during init
const MONITOR_REQUEST_DELAY = 8000; // 8 seconds during monitoring

async function waitForRequestSlot() {
    const now = Date.now();
    const timeSinceLastRequest = now - lastRequestTime;
    const delayRequired = initializationComplete ? MONITOR_REQUEST_DELAY : INIT_REQUEST_DELAY;
    
    if (timeSinceLastRequest < delayRequired) {
        const waitTime = delayRequired - timeSinceLastRequest;
        if (initializationComplete) {
            Logger.debug(`Throttling - waiting ${waitTime}ms before next request`);
        }
        await new Promise(resolve => setTimeout(resolve, waitTime));
    }
    
    lastRequestTime = Date.now();
}

export function markInitializationComplete() {
    initializationComplete = true;
    Logger.info('✓ Initialization complete - enabling request throttling for monitoring');
}

const algorithm_settings = ConfigurationManager.getAlgorithmSetting
const vinted_api_domain_extension = algorithm_settings.vinted_api_domain_extension;

const BASE_HEADERS = {
    'Accept': 'application/json, text/plain, */*',
    'Accept-Encoding': 'gzip, deflate, br',
    'Accept-Language': 'en-GB,en;q=0.9,en-US;q=0.8',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'Pragma': 'no-cache',
    'Sec-Fetch-Dest': 'empty',
    'Sec-Fetch-Mode': 'cors',
    'Sec-Fetch-Site': 'same-origin',
    'Sec-GPC': '1',
    'Origin': `https://www.vinted.${vinted_api_domain_extension}`,
    'Referer': `https://www.vinted.${vinted_api_domain_extension}/`,
    'DNT': '1',
    'Upgrade-Insecure-Requests': '1',
    'Sec-Ch-Ua': '"Not A(Brand";v="99", "Google Chrome";v="121", "Chromium";v="121"',
    'Sec-Ch-Ua-Mobile': '?0',
    'Sec-Ch-Ua-Platform': '"Windows"',
    'TE': 'trailers',
    'X-Requested-With': 'XMLHttpRequest',
    'Viewport-Width': '1920',
    'Device-Memory': '8',
};

class RequestBuilder {
    constructor(url, method = 'GET') {
        this.url = url;
        this.method = method.toUpperCase(); // default is GET, but can be POST, PUT, DELETE, etc.
        this.headers = { ...BASE_HEADERS };
        this.proxy = null;
        this.timeout = 5000; // default timeout in milliseconds
        this.params = {};
        this.data = null; // used for POST/PUT requests
        
        return this; // return the instance to allow chaining
    }

    // Set custom headers
    setHeaders(headers) {
        this.headers = { ...this.headers, ...headers };
        return this; // return the instance to allow chaining
    }

    // Set proxy from proxy manager
    setProxy(proxy) {
        proxy = ProxyManager.getProxyAgent(proxy);

        this.proxy = proxy;
        return this;
    }

    // Set Next Proxy
    setNextProxy() {
        const proxy = ProxyManager.getNewProxy();
        if (proxy) {
            this.setProxy(proxy);
        }
        // If no proxy available (dev mode), continue without one
        return this
    }

    // Set request timeout
    setTimeout(timeout) {
        this.timeout = timeout;
        return this;
    }

    // Add URL parameters (query parameters for GET/DELETE, or params for other methods)
    setParams(params) {
        this.params = { ...this.params, ...params };
        return this;
    }

    // Set request body data for POST/PUT/PATCH/DELETE requests
    setData(data) {
        this.data = data;
        return this;
    }

    // Change the HTTP method dynamically
    setMethod(method) {
        this.method = method.toUpperCase();
        return this;
    }

    setCookie(cookie) {
        this.headers['Cookie'] = cookie;
        return this;
    }

    // Build and send the request
    async send() {
        // Wait until it's time to make the next request (one every 10 seconds)
        await waitForRequestSlot();

        // Get a random user-agent
        const userAgent = getRandom( (ua) => {
            return parseFloat(ua.browserVersion) >= 50;
        });

        Logger.debug(`Sending request to ${this.url} with user-agent: ${userAgent}`);

        this.headers['User-Agent'] = userAgent;

        const config = {
            method: this.method,
            url: this.url,
            headers: this.headers,
            timeout: this.timeout,
            params: this.params,
        };

        // Add proxy agents if proxy is available
        if (this.proxy) {
            config.httpAgent = this.proxy.http;
            config.httpsAgent = this.proxy.https;
        }

        // If the method is POST, PUT, PATCH, DELETE, and body data exists, add it to the request
        if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(this.method) && this.data) {
            config.data = this.data;
        }

        try {
            const response = await axios(config);
            response.success = response.status >= 200 && response.status < 300;
            
            return response
        } catch (error) {
            // if response is a 404 it's not an error
            if (error.response && error.response.status === 404) {
                throw new Error('Not found');
            }

            Logger.debug(`Error sending request to ${this.url}, status: ${error.response.status}`);
            this.proxy && ProxyManager.removeTemporarlyInvalidProxy(this.proxy);
            throw error;
        }
    }
}

RequestBuilder.get = (url) => new RequestBuilder(url, 'GET');
RequestBuilder.post = (url) => new RequestBuilder(url, 'POST');
RequestBuilder.put = (url) => new RequestBuilder(url, 'PUT');

export default RequestBuilder;