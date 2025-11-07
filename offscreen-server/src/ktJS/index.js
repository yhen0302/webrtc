import * as Bol3D from './main.js'
import { STATE } from './STATE.js'
import { cloneDeep } from './util.js'
import { Container } from './container.js'
import { CACHE } from './CACHE.js'


export function init(data , callback) {
  const domElement = data.canvas
  const inputElement = data.inputElement


  fetch(`${STATE.PUBLIC_PATH}/editor/bol3d.json`) // 配置文件路径
    .then((res) => {
      return res.json()
    })
    .then((result) => {
      const nodeData = result.data
      const fileList = result.fileList

      const container = new Container(inputElement, domElement, {
        publicPath: `${STATE.PUBLIC_PATH}`,
        assetsPath: `${STATE.PUBLIC_PATH}/editor/`, // 节点解析，资源文件路径（包含模型, hdr，天空盒，材质贴图， 图片等）
      })


      const jsonParser = new Bol3D.JSONParser({
        container,
        modelUrls: fileList
      })
      container.loadModelsByUrl({
        // prefix: '',  // 路径前缀， 模型地址最终为 `${STATE.PUBLIC_PATH}/editor/${prefix}/fileName`
        modelUrls: jsonParser.modelUrls,
        onProgress: (model, evt) => {
          // console.log('progress', model)
        },
        onLoad: (evt) => {
          CACHE.container = evt
          jsonParser.sceneTreeNodes = cloneDeep(nodeData)
          jsonParser.generateModelAndCloneList()
          jsonParser.updateSceneTreeNodesByOld(nodeData)
          jsonParser.parseNodes(jsonParser.sceneTreeNodes, jsonParser.nodes)
          // 以前的事件使用方法不变
          evt.pickHelper.ondblclick = (e) => {
            // console.log('3d canvas dblclick', e)
            // if (e.objects?.[0]?.object) e.objects[0].object.visible = false
          }
          evt.pickHelper.onhover = (e) => {
            // console.log('3d canvas hover', e)
          }
          evt.pickHelper.onclick = (e) => {
            // console.log('3d canvas onclick', e)
            // if (e.objects?.[0]?.object) e.objects[0].object.visible = false
          }


          /**
           *  根据jsonParser.nodes中的节点更新3D场景，注意，调用该方法会覆盖onProgress中的模型编辑操作
           *  因此，想要在代码中二次编辑模型，需在该方法调用之后再调用
           */

          // evt.renderer.setAnimationLoop(evt.animation.bind(evt))

          evt.updateSceneByNodes(jsonParser.nodes[0], 0, () => {
            // update clickObjects
            evt.scene.children.forEach((sModel) => {
              // model pickable update
              if (sModel.userData.fileName && sModel.userData.fileName !== '' && sModel.visible) {
                // setPickable(sModel, evt)
              }
            })

            // evt.renderer.setAnimationLoop(null)

            callback && callback(evt)
          })

        }
      })
    })


}




// 将模型添加到clickObjects（visible为false的不添加）
function setPickable(model, evt) {
  const container = evt !== undefined ? evt : CACHE.container
  if (!model.visible) return
  if (model.isMesh) container.clickObjects.push(model)
  if (model.children && model.children.length > 0) {
    model.children.forEach((child) => {
      setPickable(child, container)
    })
  }
}