import { init } from './index.js';
import * as Bol3D from './main.js'
import { CACHE } from './CACHE.js'

function noop() {
}

class ElementProxyReceiver extends Bol3D.EventDispatcher {

    constructor() {

        super();
        // because OrbitControls try to set style.touchAction;
        this.style = {};

    }
    get clientWidth() {

        return this.width;

    }
    get clientHeight() {

        return this.height;

    }
    // OrbitControls call these as of r132. Maybe we should implement them
    setPointerCapture() { }
    releasePointerCapture() { }
    getBoundingClientRect() {

        return {
            left: this.left,
            top: this.top,
            width: this.width,
            height: this.height,
            right: this.left + this.width,
            bottom: this.top + this.height,
        };

    }
    handleEvent(data) {

        if (data.type === 'size') {

            this.left = data.left;
            this.top = data.top;
            this.width = data.width;
            this.height = data.height;
            return;

        }

        data.preventDefault = noop;
        data.stopPropagation = noop;
        this.dispatchEvent(data);

    }
    focus() {
        // no-op
    }

}

class ProxyManager {

    constructor() {

        this.targets = {};
        this.handleEvent = this.handleEvent.bind(this);

    }
    makeProxy(data) {

        const { id } = data;
        const proxy = new ElementProxyReceiver();
        this.targets[id] = proxy;

    }
    getProxy(id) {

        return this.targets[id];

    }
    handleEvent(data) {

        this.targets[data.id].handleEvent(data.data);

    }

}

const proxyManager = new ProxyManager();

let orbitControls
function start(data) {

    const proxy = proxyManager.getProxy(data.canvasId);
    proxy.ownerDocument = proxy; // HACK!
    self.document = {}; // HACK!
    init({
        canvas: data.canvas,
        inputElement: proxy,
    }, (container) => {
        CACHE.container = container
        self.postMessage({ type: 'loaded' })
    });

}

const getRaycasterObjects = (event) => {
    const camera = CACHE.container.camera
    CACHE.container.pickHelper.setPickPosition(event)
    const clickObjects = CACHE.container.clickObjects
    CACHE.container.pickHelper.raycaster.setFromCamera(CACHE.container.pickHelper.pickPosition, camera)
    let intersects = CACHE.container.pickHelper.raycaster.intersectObjects(clickObjects)
    CACHE.container.pickHelper.isClickMeshforShow && (intersects = intersects.filter((item) => item.object.visible))

    return intersects
}

function control(e) {
    if (!CACHE.container) return

    const data = e.data

    if (data.type === 'mousedown') {
        // camera control
        CACHE.container.controls.onMouseDown(data)
    } else if (data.type === 'dragmove') {
        CACHE.container.controls.onMouseMove(data)
    } else if (data.type === 'mouseup') {
        // camera control
        CACHE.container.controls.onMouseUp(data)
        // events
        if (data.button === 0 && data.moveDistance <= 16) {
            const objects = getRaycasterObjects(data)
            CACHE.container.pickHelper.dispatchEvent({ type: 'bolClick', objects, event: data })
        }
    } else if (data.type === 'wheel') {
        CACHE.container.controls.onMouseWheel(data)
    } else if (data.type === 'mousemove') {
        // events
        const objects = getRaycasterObjects(data)
        CACHE.container.pickHelper.dispatchEvent({ type: 'bolHover', objects, event: data })
    } else if (data.type === 'dblclick') {
        if (data.button === 0 && data.moveDistance <= 16) {
            const objects = getRaycasterObjects(data)
            CACHE.container.pickHelper.dispatchEvent({ type: 'bolDblClick', objects, event: data })
        }
    }
}



function initVideo(e) {
    let lastUpdate = 0
    const targetFPS = 24 // 目标传输帧率
    function sendFrameToWorker(now) {
        if (now - lastUpdate >= 1000 / targetFPS) {
            self.postMessage({ type: 'updateVideo' })
            lastUpdate = now
        }
        requestAnimationFrame(sendFrameToWorker)
    }
    sendFrameToWorker()
}


let previousBitmap = null
function updateVideoTexture(e) {

    console.log('updateVideoTexture', e)
    const bitmap = e.bitmap

    if (!CACHE.container.videoMesh) {
        CACHE.container.videoMesh = new Bol3D.Mesh(new Bol3D.PlaneGeometry(1000, 1000), new Bol3D.MeshBasicMaterial({ color: '#ffffff', map: new Bol3D.Texture(bitmap), side: 2 }))
        CACHE.container.videoMesh.position.y = 2000
        CACHE.container.scene.add(CACHE.container.videoMesh)
        console.log(CACHE.container.videoMesh)
    }

    if (previousBitmap) previousBitmap.close()
    previousBitmap = bitmap

    CACHE.container.videoMesh.material.map.source.data = bitmap
    CACHE.container.videoMesh.material.needsUpdate = true
    CACHE.container.videoMesh.material.map.needsUpdate = true

}


function makeProxy(data) {

    proxyManager.makeProxy(data);

}


function render(e) {
    console.log('render', e)
    if (CACHE.container) CACHE.container.animation()
}

const handlers = {
    start,
    makeProxy,
    event: proxyManager.handleEvent,
    control,
    updateVideoTexture,
    initVideo,
    render
};


self.onmessage = function (e) {

    const fn = handlers[e.data.type];
    fn && fn(e.data);

};
