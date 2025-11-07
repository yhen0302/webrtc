import * as Bol3D from './main.js'

export class PickHelper extends Bol3D.EventDispatcher {

    constructor(inputElement, container) {
        super()

        this.container = container
        this.isClickMeshforShow = false
        this.raycaster = new Bol3D.Raycaster();
        this.pickedObject = null;
        this.pickedObjectSavedColor = 0;
        this.pickPosition = { x: - 2, y: - 2 };
        this.inputElement = inputElement
        this.clickCount = 0 // 点击计数，区分单击双击事件

        this.clearPickPosition()

        this.click = []
        this.dblclick = []
        this.hover = []

        this.isDrag = false
        this.enabled = {
            dblclick: true,
            click: true,
            hover: true
        }

        this.initEvents()

    }

    initEvents() {
        const domElement = this.inputElement


        const mousemove = (event) => {
            // event.preventDefault()
            
            if (this.hoverTimer || !this.enabled.hover) return
            this.hoverTimer = setTimeout(() => {
                this.hoverTimer = null
            }, 30)
            if (!this.isDrag) this.handlePointerMove(event)
        }

        const touchstart = ( event ) => {

            // prevent the window from scrolling
            event.preventDefault();
            this.clickCount++
            this.dragTimer = setTimeout(() => {
                this.isDrag = true
                this.clickCount = 0
            }, 200)
    
        }

        const touchend = (event) => {
            // event.preventDefault()
            if (this.clickTimer) clearTimeout(this.clickTimer)
            this.clickTimer = setTimeout(() => {
                if (!this.isDrag) this.handlePointerUp(event)
                this.isDrag = false
            }, 200)
            if (this.dragTimer) clearTimeout(this.dragTimer)
        }

        domElement.addEventListener( 'mousemove', mousemove.bind(this) );
        domElement.addEventListener( 'mousedown', touchstart.bind(this), { passive: false } );
        domElement.addEventListener( 'mouseup', touchend.bind(this) );

    }

    handlePointerUp(event) {
        const camera = this.container.camera
        this.setPickPosition(event)
        const clickObjects = this.container.clickObjects
        this.raycaster.setFromCamera(this.pickPosition, camera)
        let intersects = this.raycaster.intersectObjects(clickObjects)
        this.isClickMeshforShow && (intersects = intersects.filter((item) => item.object.visible))
        const type = this.clickCount >= 2 ? 'bolDblClick' : 'bolClick'
        this.dispatchEvent({ type, objects: intersects, event })
        this.clickCount = 0
        this.clickTimer = null
    }

    handlePointerMove(event) {
        const camera = this.container.camera
        this.setPickPosition(event)
        const clickObjects = this.container.clickObjects
        this.raycaster.setFromCamera(this.pickPosition, camera)
        let intersects = this.raycaster.intersectObjects(clickObjects)
        this.isClickMeshforShow && (intersects = intersects.filter((item) => item.object.visible))
        this.dispatchEvent({ type: 'bolHover', objects: intersects, event })
    }

    set onclick(func) {
        if (func != undefined && func instanceof Function) {
            this.click.push(func)
            this.addEventListener('bolClick', func)
        }
        if (func === null) {
            this.click.forEach((f) => {
                this.removeEventListener('bolClick', f)
            })
            this.click = []
        }
    }

    get onclick() {
        return this.click
    }


    set ondblclick(func) {
        if (func != undefined && func instanceof Function) {
            this.dblclick.push(func)
            this.addEventListener('bolDblClick', func)
        }
        if (func === null) {
            this.dblclick.forEach((f) => {
                this.removeEventListener('bolDblClick', f)
            })
            this.dblclick = []
        }
    }

    get ondblclick() {
        return this.dblclick
    }

    set onhover(func) {
        if (func != undefined && func instanceof Function) {
            this.hover.push(func)
            this.addEventListener('bolHover', func)
        }

        if (func === null) {
            this.hover.forEach((f) => {
                this.removeEventListener('bolHover', f)
            })
            this.hover = []
        }
    }

    get onhover() {
        return this.hover
    }


    pick(normalizedPosition, scene, camera) {

        // restore the color if there is a picked object
        if (this.pickedObject) {

            this.pickedObject.material.color.setHex(this.pickedObjectSavedColor);
            this.pickedObject = undefined;

        }

        // cast a ray through the frustum
        this.raycaster.setFromCamera(normalizedPosition, camera);
        // get the list of objects the ray intersected
        const intersectedObjects = this.raycaster.intersectObjects(scene.children);
        if (intersectedObjects.length) {

            // pick the first object. It's the closest one
            this.pickedObject = intersectedObjects[0].object;
            // save its color
            this.pickedObjectSavedColor = this.pickedObject.material.color.getHex();
            // set its emissive color to flashing red/yellow
            this.pickedObject.material.color.setHex((time * 8) % 2 > 1 ? 0xFFFF00 : 0xFF0000);

        }

    }

    setPickPosition(event) {
        const pos = this.getCanvasRelativePosition(event);
        this.pickPosition.x = (pos.x / this.inputElement.clientWidth) * 2 - 1;
        this.pickPosition.y = (pos.y / this.inputElement.clientHeight) * - 2 + 1; // note we flip Y
    }

    clearPickPosition() {

        // unlike the mouse which always has a position
        // if the user stops touching the screen we want
        // to stop picking. For now we just pick a value
        // unlikely to pick something
        this.pickPosition.x = - 100000;
        this.pickPosition.y = - 100000;

    }

    getCanvasRelativePosition(event) {

        const rect = this.inputElement.getBoundingClientRect();
        return {
            x: event.clientX - rect.left,
            y: event.clientY - rect.top,
        };

    }

}



