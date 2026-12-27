// 把 simple-mind-map（MIT）里要用的部分打成一个文件。改这里之后运行 engine/build.sh。
import MindMap from 'simple-mind-map/index.js'
import Drag from 'simple-mind-map/src/plugins/Drag.js'
import Select from 'simple-mind-map/src/plugins/Select.js'
import KeyboardNavigation from 'simple-mind-map/src/plugins/KeyboardNavigation.js'
import AssociativeLine from 'simple-mind-map/src/plugins/AssociativeLine.js'
import OuterFrame from 'simple-mind-map/src/plugins/OuterFrame.js'
import NodeImgAdjust from 'simple-mind-map/src/plugins/NodeImgAdjust.js'
import MindMapLayoutPro from 'simple-mind-map/src/plugins/MindMapLayoutPro.js'
import Export from 'simple-mind-map/src/plugins/Export.js'
import ExportPDF from 'simple-mind-map/src/plugins/ExportPDF.js'
import ExportXMind from 'simple-mind-map/src/plugins/ExportXMind.js'
import Style from 'simple-mind-map/src/core/render/node/Style.js'
import MindMapNode from 'simple-mind-map/src/core/render/node/MindMapNode.js'
import TextEdit from 'simple-mind-map/src/core/render/TextEdit.js'
import Base from 'simple-mind-map/src/layouts/Base.js'
import LogicalStructure from 'simple-mind-map/src/layouts/LogicalStructure.js'
import xmind from 'simple-mind-map/src/parse/xmind.js'
import JSZip from 'jszip'

;[Drag, Select, KeyboardNavigation, AssociativeLine, OuterFrame, NodeImgAdjust, MindMapLayoutPro, Export, ExportPDF, ExportXMind]
  .forEach(p => MindMap.usePlugin(p))

export { MindMap, Style, MindMapNode, TextEdit, Base, LogicalStructure, xmind, JSZip }
